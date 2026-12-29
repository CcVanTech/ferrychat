import { and, eq } from "drizzle-orm";
import postgres from "postgres";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { previewDeBorrador, aplicarCodigoEnBorrador } from "@/server/orders/promo";
import { cancelOrder, confirmOrder, createDraftOrder, pasarABorrador } from "@/server/orders/service";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let org: string;
let contact: string;
let actor: string;

beforeEach(async () => {
  org = await organizacion();
  contact = await contacto(org);
  actor = await usuario();
});

async function item(sku: string, priceMinor: number, costMinor: number | null = null, orgId = org) {
  const id = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id, organizationId: orgId, sku, name: sku, unit: "pieza",
    priceMinor, taxRateBps: 1600, stock: 20, minimumStock: 0, costMinor,
  });
  return id;
}

async function automatica(input: {
  code: string; percentBps: number; itemId: string; scope?: "item" | "linea";
  fixedValueMinor?: number; perCustomerLimit?: number | null; orgId?: string;
  maxUses?: number | null;
}) {
  const orgId = input.orgId ?? org;
  const id = newId("promoCode");
  await db().insert(schema.promoCode).values({
    id, organizationId: orgId, code: input.code, codeKey: input.code,
    kind: input.fixedValueMinor ? "fixed" : "percent",
    percentBps: input.fixedValueMinor ? null : input.percentBps,
    fixedValueMinor: input.fixedValueMinor ?? null,
    currency: input.fixedValueMinor ? "MXN" : null,
    fixedScope: input.fixedValueMinor ? (input.scope === "linea" ? "linea" : "global") : null,
    perCustomerLimit: input.perCustomerLimit ?? null,
    appliesToAll: false, active: true, timeZone: "UTC", origin: "automatica",
    maxUses: input.maxUses ?? null,
  });
  await db().insert(schema.promoCodeItem).values({
    promoId: id, organizationId: orgId, inventoryItemId: input.itemId,
  });
  return id;
}

describe("117 — política persistida, ganadores múltiples y canje transaccional", () => {
  it("gana una promoción por línea, cuadra IVA/total y libera una vez sin duplicar", async () => {
    const a = await item("A", 10000);
    const b = await item("B", 5000);
    await automatica({ code: "AUTOA", percentBps: 2000, itemId: a });
    await automatica({ code: "AUTOB", percentBps: 1000, itemId: b });
    const creado = await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: a, quantity: 1 }, { inventoryItemId: b, quantity: 1 }],
    });
    expect(creado).not.toBeNull();
    const orderId = creado!.id;
    const preview = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    expect(preview).toMatchObject({
      status: "valida", subtotalMinor: 15000, discountMinor: 2500, taxMinor: 2000, totalMinor: 14500,
    });
    if (!preview || preview.status !== "valida") return;
    const confirmado = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, promoToken: preview.previewToken,
    });
    expect(confirmado).toMatchObject({ ok: true, changed: true });
    const [orden] = await db().select().from(schema.customerOrder).where(and(
      eq(schema.customerOrder.organizationId, org), eq(schema.customerOrder.id, orderId),
    ));
    expect(orden).toMatchObject({ subtotalMinor: 15000, discountMinor: 2500, taxMinor: 2000, totalMinor: 14500 });
    const awards = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ));
    expect(awards).toHaveLength(2);
    expect(awards.every((x) => x.status === "activo")).toBe(true);
    expect(awards.map((x) => x.discountMinor).sort((x, y) => x - y)).toEqual([500, 2000]);
    const legados = await db().select().from(schema.promoRedemption).where(and(
      eq(schema.promoRedemption.organizationId, org), eq(schema.promoRedemption.orderId, orderId),
    ));
    expect(legados).toHaveLength(0);

    const reintento = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, promoToken: preview.previewToken,
    });
    expect(reintento).toMatchObject({ ok: true, changed: false });
    expect(await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ))).toHaveLength(2);

    const cancelado = await cancelOrder({ organizationId: org, orderId, actorUserId: actor });
    expect(cancelado).toMatchObject({ ok: true });
    const liberados = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ));
    expect(liberados.every((x) => x.status === "liberado" && x.releasedAt !== null)).toBe(true);
  });

  it("vender bajo costo conocido bloquea confirmar sin exponer el costo ni dejar canjes", async () => {
    const c = await item("C", 10000, 9000);
    await automatica({ code: "AUTO20", percentBps: 2000, itemId: c });
    const creado = await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    });
    const orderId = creado!.id;
    const preview = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    expect(preview).toMatchObject({ status: "valida", discountMinor: 2000, totalMinor: 9280 });
    expect(JSON.stringify(preview)).not.toContain("9000");
    if (!preview || preview.status !== "valida") return;
    const resultado = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, promoToken: preview.previewToken,
    });
    expect(resultado).toMatchObject({ ok: false, reason: "promo_requiere_autorizacion" });
    const awards = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ));
    expect(awards).toHaveLength(0);
    const [orden] = await db().select().from(schema.customerOrder).where(and(
      eq(schema.customerOrder.organizationId, org), eq(schema.customerOrder.id, orderId),
    ));
    expect(orden?.status).toBe("borrador");
  });

  it("P-05: dos pedidos simultáneos del mismo cliente con límite 1, un cupo exacto y otro cliente/organización aislados", async () => {
    const c = await item("CONC", 10000);
    await automatica({ code: "CLIENTE1", percentBps: 1000, itemId: c, perCustomerLimit: 1 });
    const orderA = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    const orderB = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    const previewA = await previewDeBorrador(db(), org, { id: orderA, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    const previewB = await previewDeBorrador(db(), org, { id: orderB, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    expect(previewA).toMatchObject({ status: "valida", discountMinor: 1000 });
    expect(previewB).toMatchObject({ status: "valida", discountMinor: 1000 });
    if (!previewA || previewA.status !== "valida" || !previewB || previewB.status !== "valida") return;
    const [rA, rB] = await Promise.all([
      confirmOrder({ organizationId: org, orderId: orderA, actorUserId: actor, promoToken: previewA.previewToken }),
      confirmOrder({ organizationId: org, orderId: orderB, actorUserId: actor, promoToken: previewB.previewToken }),
    ]);
    const oks = [rA, rB].filter((r) => r.ok && r.changed);
    const revisiones = [rA, rB].filter((r) => !r.ok && r.reason === "promo_requiere_revision");
    expect(oks).toHaveLength(1);
    expect(revisiones).toHaveLength(1);
    const ganador = rA.ok ? orderA : orderB;
    const perdedor = rA.ok ? orderB : orderA;
    const losAwards = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.status, "activo"),
    ));
    expect(losAwards).toHaveLength(1);
    const movimientos = await db().select().from(schema.inventoryMovement).where(and(
      eq(schema.inventoryMovement.organizationId, org), eq(schema.inventoryMovement.inventoryItemId, c),
    ));
    expect(movimientos).toHaveLength(1);
    const [itemTras] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, c));
    expect(itemTras?.stock).toBe(19);

    const perdedorPreview = perdedor === orderA ? previewA : previewB;
    const reintento = await confirmOrder({
      organizationId: org, orderId: perdedor, actorUserId: actor, promoToken: perdedorPreview.previewToken,
    });
    expect(reintento).toMatchObject({ ok: false, reason: "promo_requiere_revision" });
    expect(await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.status, "activo"),
    ))).toHaveLength(1);
    const [itemTrasReintento] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, c));
    expect(itemTrasReintento?.stock).toBe(19);
    const [perdedorRow] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, perdedor));
    expect(perdedorRow?.status).toBe("borrador");

    const otroCliente = await contacto(org);
    const orderC = (await createDraftOrder({
      organizationId: org, contactId: otroCliente, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    const previewC = await previewDeBorrador(db(), org, { id: orderC, promoCode: null, currency: "MXN", contactId: otroCliente }, new Date());
    if (!previewC || previewC.status !== "valida") throw new Error("Otro cliente debía tener preview");
    expect(await confirmOrder({ organizationId: org, orderId: orderC, actorUserId: actor, promoToken: previewC.previewToken }))
      .toMatchObject({ ok: true, changed: true });

    const org2 = await organizacion();
    const contact2 = await contacto(org2);
    const actor2 = await usuario();
    const item2 = await item("CONC", 10000, null, org2);
    await automatica({ code: "CLIENTE1", percentBps: 1500, itemId: item2, perCustomerLimit: 1, orgId: org2 });
    const order2 = (await createDraftOrder({
      organizationId: org2, contactId: contact2, currency: "MXN",
      lines: [{ inventoryItemId: item2, quantity: 1 }],
    }))!.id;
    const preview2 = await previewDeBorrador(db(), org2, { id: order2, promoCode: null, currency: "MXN", contactId: contact2 }, new Date());
    expect(preview2).toMatchObject({ status: "valida", discountMinor: 1500 });
    if (!preview2 || preview2.status !== "valida") return;
    expect(await confirmOrder({ organizationId: org2, orderId: order2, actorUserId: actor2, promoToken: preview2.previewToken }))
      .toMatchObject({ ok: true, changed: true });
    const awardsOrg1 = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.status, "activo"),
    ));
    const awardsOrg2 = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org2), eq(schema.promoAward.status, "activo"),
    ));
    expect(awardsOrg1).toHaveLength(2);
    expect(awardsOrg2).toHaveLength(1);
    expect(ganador).toBeDefined();
  });

  it("aplicar código nuevo evalúa 117 (fixedScope línea + exclusión), sin consumir en borrador, y devolver a borrador libera una sola vez", async () => {
    const a = await item("LA", 10000);
    const b = await item("LB", 5000);
    const promoId = newId("promoCode");
    await db().insert(schema.promoCode).values({
      id: promoId, organizationId: org, code: "LINEA500", codeKey: "LINEA500",
      kind: "fixed", percentBps: null, fixedValueMinor: 500, currency: "MXN",
      fixedScope: "linea", appliesToAll: true, active: true, timeZone: "UTC",
      origin: "codigo", validFrom: null, validTo: null,
    });
    await db().insert(schema.promoCodeExclusionItem).values({
      promoId, organizationId: org, inventoryItemId: b,
    });
    const orderId = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: a, quantity: 1 }, { inventoryItemId: b, quantity: 1 }],
    }))!.id;
    const aplicado = await aplicarCodigoEnBorrador({ organizationId: org, orderId, code: "linea 500" });
    expect(aplicado).toEqual({ ok: true, code: "LINEA500" });
    expect(await db().select().from(schema.promoAward).where(eq(schema.promoAward.organizationId, org))).toHaveLength(0);
    const preview = await previewDeBorrador(db(), org, { id: orderId, promoCode: "LINEA500", currency: "MXN", contactId: contact }, new Date());
    expect(preview).toMatchObject({ status: "valida", subtotalMinor: 15000, discountMinor: 500, taxMinor: 2320, totalMinor: 16820 });
    if (!preview || preview.status !== "valida") return;
    expect(preview.lines.find((l) => l.inventoryItemId === a)?.discountMinor).toBe(500);
    expect(preview.lines.find((l) => l.inventoryItemId === b)?.discountMinor).toBe(0);
    const confirmado = await confirmOrder({ organizationId: org, orderId, actorUserId: actor, promoToken: preview.previewToken });
    expect(confirmado).toMatchObject({ ok: true, changed: true });
    const awards = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ));
    expect(awards).toHaveLength(1);
    expect(awards[0]).toMatchObject({ discountMinor: 500, taxMinor: 1520, subtotalMinor: 10000, totalMinor: 11020, status: "activo" });
    // Cambio posterior de precio no altera el histórico congelado.
    await db().update(schema.inventoryItem).set({ priceMinor: 20000 }).where(eq(schema.inventoryItem.id, a));
    const historial = await db().select().from(schema.promoAward).where(eq(schema.promoAward.id, awards[0]!.id));
    expect(historial[0]).toMatchObject({ discountMinor: 500, taxMinor: 1520, subtotalMinor: 10000, totalMinor: 11020 });
    const [orden] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, orderId));
    expect(orden).toMatchObject({ discountMinor: 500, totalMinor: 16820 });
    const devuelto = await pasarABorrador({ organizationId: org, orderId, actorUserId: actor });
    expect(devuelto).toMatchObject({ ok: true });
    const trasDevolver = await db().select().from(schema.promoAward).where(eq(schema.promoAward.id, awards[0]!.id));
    expect(trasDevolver[0]).toMatchObject({ status: "liberado", releaseReason: "borrador", discountMinor: 500 });
    expect(trasDevolver).toHaveLength(1);
  });
});

describe("117 — autorización auditada de venta bajo costo y cupón heredado", () => {
  async function bajoCosto(precio = 10000, costo: number | null = 9000) {
    const c = await item(`BC-${newId("inventoryItem").slice(-4)}`, precio, costo);
    await automatica({ code: `AUTO-${newId("inventoryItem").slice(-4)}`, percentBps: 2000, itemId: c });
    const orderId = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    const preview = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!preview || preview.status !== "valida") throw new Error("Preview esperada válida");
    return { itemId: c, orderId, preview };
  }

  it("vendedor bloqueado; admin sin motivo rechazado; admin con motivo confirma y audita una sola vez", async () => {
    const c = await item("BC-ROL", 10000, 9000);
    await automatica({ code: "AUTO-ROL", percentBps: 2000, itemId: c });
    const orderId = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    const preview = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!preview || preview.status !== "valida") throw new Error("Preview esperada");
    expect(preview.requiereAutorizacion).toBe(true);
    expect(JSON.stringify(preview)).not.toContain("9000");

    const vendedor = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: preview.previewToken,
    });
    expect(vendedor).toMatchObject({ ok: false, reason: "promo_requiere_autorizacion" });
    expect(JSON.stringify(vendedor)).not.toMatch(/9000|margen|costo/i);

    const sinMotivo = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: true, promoToken: preview.previewToken,
    });
    expect(sinMotivo).toMatchObject({ ok: false, reason: "motivo_autorizacion_requerido" });

    const ok = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: true,
      motivoAutorizacion: "Liquidación aprobada por gerencia", promoToken: preview.previewToken,
    });
    expect(ok).toMatchObject({ ok: true, changed: true });
    const autorizaciones = await db().select().from(schema.orderCostAuthorization).where(and(
      eq(schema.orderCostAuthorization.organizationId, org), eq(schema.orderCostAuthorization.orderId, orderId),
    ));
    expect(autorizaciones).toHaveLength(1);
    expect(autorizaciones[0]).toMatchObject({ actorUserId: actor, reason: "Liquidación aprobada por gerencia" });
    expect(autorizaciones[0]!.createdAt).toBeInstanceOf(Date);
    const auditoria = await db().select().from(schema.authorizationAudit).where(and(
      eq(schema.authorizationAudit.organizationId, org),
      eq(schema.authorizationAudit.action, "pedido.autorizacion_costo"),
      eq(schema.authorizationAudit.targetId, orderId),
    ));
    expect(auditoria).toHaveLength(1);

    const reintento = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: true,
      motivoAutorizacion: "Otro motivo", promoToken: preview.previewToken,
    });
    expect(reintento).toMatchObject({ ok: true, changed: false });
    expect(await db().select().from(schema.orderCostAuthorization).where(eq(schema.orderCostAuthorization.orderId, orderId))).toHaveLength(1);
    const movs = await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, orderId));
    expect(movs).toHaveLength(1);
    const [it] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, c));
    expect(it?.stock).toBe(19);
  });

  it("cambio de costo o precio entre vista previa y confirmación exige revisar de nuevo", async () => {
    const { itemId, orderId, preview } = await bajoCosto();
    await db().update(schema.inventoryItem).set({ costMinor: 9500 }).where(eq(schema.inventoryItem.id, itemId));
    const r = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: true,
      motivoAutorizacion: "Motivo válido", promoToken: preview.previewToken,
    });
    expect(r).toMatchObject({ ok: false, reason: "promo_requiere_revision" });
    expect(await db().select().from(schema.orderCostAuthorization).where(eq(schema.orderCostAuthorization.orderId, orderId))).toHaveLength(0);
    const [orden] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, orderId));
    expect(orden?.status).toBe("borrador");
  });

  it("cupón heredado 094 bajo costo también exige autorización", async () => {
    const c = await item("BC-LEGACY", 10000, 9000);
    const promoId = newId("promoCode");
    await db().insert(schema.promoCode).values({
      id: promoId, organizationId: org, code: "LEG-BC", codeKey: "LEG-BC",
      kind: "percent", percentBps: 2000, appliesToAll: true, active: true,
      timeZone: "UTC", origin: "codigo",
    });
    const orderId = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    expect(await aplicarCodigoEnBorrador({ organizationId: org, orderId, code: "LEG-BC" })).toMatchObject({ ok: true });
    const preview = await previewDeBorrador(db(), org, { id: orderId, promoCode: "LEG-BC", currency: "MXN", contactId: contact }, new Date());
    if (!preview || preview.status !== "valida") throw new Error("Preview legada esperada");
    expect(preview.requiereAutorizacion).toBe(true);
    expect(JSON.stringify(preview)).not.toContain("9000");
    expect(await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: preview.previewToken,
    })).toMatchObject({ ok: false, reason: "promo_requiere_autorizacion" });
    expect(await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: true,
      motivoAutorizacion: "Autorizado mostrador", promoToken: preview.previewToken,
    })).toMatchObject({ ok: true, changed: true });
    expect(await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, orderId))).toHaveLength(1);
    expect(await db().select().from(schema.orderCostAuthorization).where(eq(schema.orderCostAuthorization.orderId, orderId))).toHaveLength(1);
  });

  it("venta normal bajo costo exige autorización de precio; costo null y costo 0 no bloquean", async () => {
    const sinDesc = await item("BC-SIN", 8000, 9500);
    const p1 = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: sinDesc, quantity: 1 }],
    }))!.id;
    expect(await confirmOrder({ organizationId: org, orderId: p1, actorUserId: actor, puedeAutorizarBajoCosto: false }))
      .toMatchObject({ ok: false, reason: "precio_requiere_autorizacion" });

    const nulo = await item("BC-NULL", 10000, null);
    await automatica({ code: "AUTO-NULL", percentBps: 2000, itemId: nulo });
    const p2 = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: nulo, quantity: 1 }],
    }))!.id;
    const prev2 = await previewDeBorrador(db(), org, { id: p2, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!prev2 || prev2.status !== "valida") throw new Error("Preview nula esperada");
    expect(await confirmOrder({
      organizationId: org, orderId: p2, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prev2.previewToken,
    })).toMatchObject({ ok: true, changed: true });

    const cero = await item("BC-CERO", 10000, 0);
    await automatica({ code: "AUTO-CERO", percentBps: 2000, itemId: cero });
    const p3 = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: cero, quantity: 1 }],
    }))!.id;
    const prev3 = await previewDeBorrador(db(), org, { id: p3, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!prev3 || prev3.status !== "valida") throw new Error("Preview cero esperada");
    expect(await confirmOrder({
      organizationId: org, orderId: p3, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prev3.previewToken,
    })).toMatchObject({ ok: true, changed: true });
  });

  it("otra organización no puede confirmar ni autorizar el pedido ajeno", async () => {
    const { orderId, preview } = await bajoCosto();
    const org2 = await organizacion();
    const outro = await usuario();
    const r = await confirmOrder({
      organizationId: org2, orderId, actorUserId: outro, puedeAutorizarBajoCosto: true,
      motivoAutorizacion: "Intento ajeno", promoToken: preview.previewToken,
    });
    expect(r).toMatchObject({ ok: false, reason: "not_found" });
    expect(await db().select().from(schema.orderCostAuthorization).where(eq(schema.orderCostAuthorization.orderId, orderId))).toHaveLength(0);
  });

  it("dos confirmaciones simultáneas por el último cupo GLOBAL maxUses en camino 117", async () => {
    const c = await item("BC-GLOBAL", 10000, null);
    await automatica({ code: "AUTO-GLOBAL", percentBps: 1000, itemId: c, maxUses: 1 });
    const a = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    const b = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    const prevA = await previewDeBorrador(db(), org, { id: a, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    const prevB = await previewDeBorrador(db(), org, { id: b, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!prevA || prevA.status !== "valida" || !prevB || prevB.status !== "valida") throw new Error("Previews esperadas");
    const [rA, rB] = await Promise.all([
      confirmOrder({ organizationId: org, orderId: a, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prevA.previewToken }),
      confirmOrder({ organizationId: org, orderId: b, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prevB.previewToken }),
    ]);
    expect([rA, rB].filter((r) => r.ok && r.changed)).toHaveLength(1);
    expect([rA, rB].filter((r) => !r.ok && r.reason === "promo_requiere_revision")).toHaveLength(1);
    const awards = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.status, "activo"),
    ));
    expect(awards).toHaveLength(1);
    expect(await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.organizationId, org))).toHaveLength(1);
    const [it] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, c));
    expect(it?.stock).toBe(19);
  });
});

describe("117 — concurrencia de precio/IVA con la confirmación", () => {
  it("dos conexiones: cambio concurrente de precio e IVA se rechaza por token sin efectos parciales; la nueva vista confirma con totales íntegros", async () => {
    const c = await item("RACE-IVA", 10000, null);
    await automatica({ code: "AUTO-RACE", percentBps: 2000, itemId: c });
    const orderId = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    }))!.id;
    const prev = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!prev || prev.status !== "valida") throw new Error("Preview esperada");
    expect(prev).toMatchObject({ subtotalMinor: 10000, discountMinor: 2000, taxMinor: 1280, totalMinor: 9280 });

    const url = process.env.ORDERS_TEST_DATABASE_URL!;
    const cambiador = postgres(url, { max: 1, connection: { TimeZone: "UTC" } });
    const observador = postgres(url, { max: 1 });
    try {
      let confirmacion: ReturnType<typeof confirmOrder> | undefined;
      let bloqueado = false;
      await cambiador.begin(async (tx) => {
        const cambiadas = await tx`update inventory_item set price_minor = 12000, tax_rate_bps = 800 where id = ${c} returning id`;
        expect(cambiadas).toHaveLength(1);
        confirmacion = confirmOrder({
          organizationId: org, orderId, actorUserId: actor, promoToken: prev.previewToken,
        });
        for (let intento = 0; intento < 200 && !bloqueado; intento++) {
          const [fila] = await observador`
            select count(*)::int as n from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`;
          bloqueado = (fila?.n ?? 0) > 0;
          if (!bloqueado) await new Promise((r) => setTimeout(r, 25));
        }
      });
      const r = await confirmacion!;
      expect(bloqueado).toBe(true);
      expect(r).toMatchObject({ ok: false, reason: "promo_requiere_revision" });
      const [orden] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, orderId));
      expect(orden).toMatchObject({ status: "borrador", subtotalMinor: 0, discountMinor: 0, taxMinor: 0, totalMinor: 0 });
      expect(await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, orderId))).toHaveLength(0);
      expect(await db().select().from(schema.promoAward).where(eq(schema.promoAward.orderId, orderId))).toHaveLength(0);
      const [articulo] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, c));
      expect(articulo).toMatchObject({ stock: 20, priceMinor: 12000, taxRateBps: 800 });

      const prev2 = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
      expect(prev2).toMatchObject({ status: "valida", subtotalMinor: 12000, discountMinor: 2400, taxMinor: 768, totalMinor: 10368 });
      if (!prev2 || prev2.status !== "valida") return;
      expect(await confirmOrder({
        organizationId: org, orderId, actorUserId: actor, promoToken: prev2.previewToken,
      })).toMatchObject({ ok: true, changed: true });
      const [final] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, orderId));
      expect(final).toMatchObject({ status: "confirmado", subtotalMinor: 12000, discountMinor: 2400, taxMinor: 768, totalMinor: 10368 });
      const lineas = await db().select().from(schema.customerOrderLine).where(eq(schema.customerOrderLine.orderId, orderId));
      expect(lineas).toHaveLength(1);
      for (const l of lineas) {
        expect(l.unitPriceMinor * l.quantity).toBe(l.lineSubtotalMinor);
      }
      const netos = lineas.reduce((s, l) => s + (l.lineSubtotalMinor - l.lineDiscountMinor), 0);
      const ivas = lineas.reduce((s, l) => s + l.lineTaxMinor, 0);
      expect(netos + ivas).toBe(final!.totalMinor);
      expect(lineas[0]).toMatchObject({ unitPriceMinor: 12000, taxRateBps: 800, lineSubtotalMinor: 12000, lineDiscountMinor: 2400, lineTaxMinor: 768 });

      // Solo IVA: un cambio de tasa posterior a la vista también exige revisión.
      const o2 = (await createDraftOrder({
        organizationId: org, contactId: contact, currency: "MXN",
        lines: [{ inventoryItemId: c, quantity: 1 }],
      }))!.id;
      const prev3 = await previewDeBorrador(db(), org, { id: o2, promoCode: null, currency: "MXN", contactId: contact }, new Date());
      if (!prev3 || prev3.status !== "valida") throw new Error("Preview esperada 2");
      await db().update(schema.inventoryItem).set({ taxRateBps: 1600 }).where(eq(schema.inventoryItem.id, c));
      expect(await confirmOrder({
        organizationId: org, orderId: o2, actorUserId: actor, promoToken: prev3.previewToken,
      })).toMatchObject({ ok: false, reason: "promo_requiere_revision" });
      const [o2fila] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, o2));
      expect(o2fila?.status).toBe("borrador");
      expect(await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, o2))).toHaveLength(0);
    } finally {
      await cambiador.end();
      await observador.end();
    }
  });
});

describe("117 — la señal de costo solo cuenta líneas con descuento > 0", () => {
  it("A con descuento sobre costo + B sin descuento bajo costo no pide autorización; con B descontado sí (heredado y 117)", async () => {
    const a = await item("MIX-A", 10000, 6000);
    const b = await item("MIX-B", 1000, 9000);

    // Camino heredado 094: el código solo alcanza A; B está bajo costo sin descuento.
    const promoId = newId("promoCode");
    await db().insert(schema.promoCode).values({
      id: promoId, organizationId: org, code: "LEG-MIX", codeKey: "LEG-MIX",
      kind: "percent", percentBps: 3000, appliesToAll: false, active: true,
      timeZone: "UTC", origin: "codigo",
    });
    await db().insert(schema.promoCodeItem).values({ promoId, organizationId: org, inventoryItemId: a });
    const ordenLegacy = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: a, quantity: 1 }, { inventoryItemId: b, quantity: 1 }],
    }))!.id;
    expect(await aplicarCodigoEnBorrador({ organizationId: org, orderId: ordenLegacy, code: "LEG-MIX" })).toMatchObject({ ok: true });
    const prevLegacy = await previewDeBorrador(db(), org, { id: ordenLegacy, promoCode: "LEG-MIX", currency: "MXN", contactId: contact }, new Date());
    if (!prevLegacy || prevLegacy.status !== "valida") throw new Error("Preview heredada esperada");
    expect(prevLegacy.requiereAutorizacion).toBe(false);
    // B (sin descuento) está bajo costo: exige autorización de precio, no la del descuento.
    expect(await confirmOrder({
      organizationId: org, orderId: ordenLegacy, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prevLegacy.previewToken,
    })).toMatchObject({ ok: false, reason: "precio_requiere_autorizacion" });

    // Camino 117: automática alcanza solo A.
    await automatica({ code: "AUTO-MIX-A", percentBps: 3000, itemId: a });
    const orden117 = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: a, quantity: 1 }, { inventoryItemId: b, quantity: 1 }],
    }))!.id;
    const prev117 = await previewDeBorrador(db(), org, { id: orden117, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!prev117 || prev117.status !== "valida") throw new Error("Preview 117 esperada");
    expect(prev117.requiereAutorizacion).toBe(false);
    expect(await confirmOrder({
      organizationId: org, orderId: orden117, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prev117.previewToken,
    })).toMatchObject({ ok: false, reason: "precio_requiere_autorizacion" });

    // Al descontar también B (automática para todo), sí exige autorización.
    await automatica({ code: "AUTO-MIX-TODO", percentBps: 3000, itemId: b });
    const ordenBajo = (await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: a, quantity: 1 }, { inventoryItemId: b, quantity: 1 }],
    }))!.id;
    const prevBajo = await previewDeBorrador(db(), org, { id: ordenBajo, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!prevBajo || prevBajo.status !== "valida") throw new Error("Preview bajo costo esperada");
    expect(prevBajo.requiereAutorizacion).toBe(true);
    expect(await confirmOrder({
      organizationId: org, orderId: ordenBajo, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prevBajo.previewToken,
    })).toMatchObject({ ok: false, reason: "promo_requiere_autorizacion" });
  });
});
