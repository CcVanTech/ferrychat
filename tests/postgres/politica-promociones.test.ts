import { and, eq } from "drizzle-orm";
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
