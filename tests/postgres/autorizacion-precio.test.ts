import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import {
  autorizarPrecioBajoCosto, estadosAutorizacionPrecio, referenciaAutorizacionPrecio, tieneAutorizacionPrecioVigente,
} from "@/server/orders/autorizacion-precio";
import { exportarCatalogoCsv, aplicarImportacion } from "@/server/orders/inventario-csv";
import { previewDeBorrador } from "@/server/orders/promo";
import { updateInventoryItem } from "@/server/orders/service";
import { confirmOrder, createDraftOrder } from "@/server/orders/service";
import { usarPostgresDePedidos } from "./fixture-pedidos";

const m = vi.hoisted(() => ({ sesion: null as null | {
  organizationId: string; userId: string; role: string;
  efectivos: null | {
    permitidos: string[]; organizationId?: string; userId?: string; miembroId?: string | null;
    membresiaVigenteId?: string | null; rolBase?: string | null; perfil?: string;
    modulos?: Record<string, boolean>; credencial?: null; detalle?: unknown[];
  };
} }));
vi.mock("@/lib/auth/session", () => {
  class UnauthorizedError extends Error {}
  return { UnauthorizedError, requireSession: async () => m.sesion, sesionDeCabeceras: async () => m.sesion };
});
import { POST as autorizarRuta } from "@/app/api/inventory/[id]/price-authorization/route";
import { POST as confirmarRuta } from "@/app/api/orders/[id]/confirm/route";
import { GET as listarInventario } from "@/app/api/inventory/route";

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let org: string; let contact: string; let actor: string;
beforeEach(async () => {
  org = await organizacion(); contact = await contacto(org); actor = await usuario();
  m.sesion = { organizationId: org, userId: actor, role: "owner", efectivos: null };
});
async function item(sku: string, priceMinor: number, costMinor: number | null = null, orgId = org) {
  const id = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id, organizationId: orgId, sku, name: `Producto ${sku}`, unit: "pieza",
    priceMinor, taxRateBps: 0, stock: 20, minimumStock: 0, costMinor,
  });
  return id;
}
const req = (id: string, body: object) => new Request(`http://localhost/api/inventory/${id}/price-authorization`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const ref = (itemId: string, price: number, cost: number, orgId = org) =>
  referenciaAutorizacionPrecio({ organizationId: orgId, itemId, priceMinor: price, costMinor: cost });

describe("117 — autorización de precio normal bajo costo", () => {
  it("autoriza de forma idempotente, audita una vez y la ruta exige permiso efectivo y Zod", async () => {
    const id = await item("P-1", 8000, 9000);
    const r1 = await autorizarPrecioBajoCosto({ organizationId: org, itemId: id, actorUserId: actor, reason: "Promo mostrador", reference: ref(id, 8000, 9000) });
    expect(r1).toMatchObject({ ok: true, already: false });
    const r2 = await autorizarPrecioBajoCosto({ organizationId: org, itemId: id, actorUserId: actor, reason: "Promo mostrador", reference: ref(id, 8000, 9000) });
    expect(r2).toMatchObject({ ok: true, already: true, id: (r1 as { id: string }).id });
    const filas = await db().select().from(schema.priceCostAuthorization).where(and(eq(schema.priceCostAuthorization.organizationId, org), eq(schema.priceCostAuthorization.inventoryItemId, id)));
    expect(filas).toHaveLength(1);
    const audit = await db().select().from(schema.authorizationAudit).where(and(eq(schema.authorizationAudit.organizationId, org), eq(schema.authorizationAudit.action, "precio.autorizacion_bajo_costo")));
    expect(audit).toHaveLength(1);

    // Ruta: miembro sin permiso 403; propietario legado 201; sin costo en el cuerpo; Zod 422.
    m.sesion = { organizationId: org, userId: actor, role: "member", efectivos: null };
    expect((await autorizarRuta(req(id, { motivo: "x", referencia: ref(id, 8000, 9000) }), params(id))).status).toBe(403);
    m.sesion = { organizationId: org, userId: actor, role: "owner", efectivos: null };
    expect((await autorizarRuta(req(id, { motivo: "", referencia: ref(id, 8000, 9000) }), params(id))).status).toBe(422);
    expect((await autorizarRuta(req(id, { motivo: "ab", referencia: ref(id, 8000, 9000) }), params(id))).status).toBe(422);
    expect(await autorizarPrecioBajoCosto({ organizationId: org, itemId: id, actorUserId: actor, reason: " ab ", reference: ref(id, 8000, 9000) }))
      .toMatchObject({ ok: false, reason: "motivo_invalido" });
    const ruta = await autorizarRuta(req(id, { motivo: "Reintento ruta", referencia: ref(id, 8000, 9000) }), params(id));
    expect(ruta.status).toBe(200);
    const cuerpo = await ruta.json();
    expect(JSON.stringify(cuerpo)).not.toMatch(/8000|9000|cost|margen/i);
    // El cuerpo viejo con costos ni siquiera valida (Zod estricto).
    const viejo = await autorizarRuta(req(id, { motivo: "Viejo", priceMinor: 8000, costMinor: 9000 }), params(id));
    expect(viejo.status).toBe(422);

    // Referencia vieja: si cambian precio o costo, 409 y no autoriza con condiciones nuevas.
    const vieja = ref(id, 8000, 9000);
    await updateInventoryItem({ organizationId: org, itemId: id, patch: { priceMinor: 7900 }, actorUserId: actor });
    const trasCambio = await autorizarPrecioBajoCosto({ organizationId: org, itemId: id, actorUserId: actor, reason: "Vieja", reference: vieja });
    expect(trasCambio).toMatchObject({ ok: false, reason: "condiciones_cambiaron" });
    expect(await tieneAutorizacionPrecioVigente(db(), org, id, 7900, 9000)).toBe(false);

    const estados = await estadosAutorizacionPrecio(db(), org, [{ id, priceMinor: 7900, costMinor: 9000 }]);
    expect(estados.get(id)).toMatchObject({ requerida: true, vigente: false });
    expect(JSON.stringify(estados.get(id))).not.toMatch(/8000|9000|cost|margen/i);

    // Carrera: una sola autorización activa.
    const otro = await item("P-2", 7000, 8000);
    const [a, b] = await Promise.all([
      autorizarPrecioBajoCosto({ organizationId: org, itemId: otro, actorUserId: actor, reason: "Concurrente A", reference: ref(otro, 7000, 8000) }),
      autorizarPrecioBajoCosto({ organizationId: org, itemId: otro, actorUserId: actor, reason: "Concurrente B", reference: ref(otro, 7000, 8000) }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect((a as { id: string }).id).toBe((b as { id: string }).id);
    expect(await db().select().from(schema.priceCostAuthorization).where(and(eq(schema.priceCostAuthorization.organizationId, org), eq(schema.priceCostAuthorization.inventoryItemId, otro)))).toHaveLength(1);
  });

  it("invalidar al cambiar precio o costo, no revive al revertir y aísla organizaciones", async () => {
    const id = await item("P-REV", 8000, 9000);
    await autorizarPrecioBajoCosto({ organizationId: org, itemId: id, actorUserId: actor, reason: "Inicial", reference: ref(id, 8000, 9000) });
    expect(await tieneAutorizacionPrecioVigente(db(), org, id, 8000, 9000)).toBe(true);
    await updateInventoryItem({ organizationId: org, itemId: id, patch: { priceMinor: 7500 }, actorUserId: actor });
    expect(await tieneAutorizacionPrecioVigente(db(), org, id, 8000, 9000)).toBe(false);
    expect(await tieneAutorizacionPrecioVigente(db(), org, id, 7500, 9000)).toBe(false);
    // Revertir no reactiva la autorización anterior.
    await updateInventoryItem({ organizationId: org, itemId: id, patch: { priceMinor: 8000 }, actorUserId: actor });
    expect(await tieneAutorizacionPrecioVigente(db(), org, id, 8000, 9000)).toBe(false);
    const filas = await db().select().from(schema.priceCostAuthorization).where(and(eq(schema.priceCostAuthorization.organizationId, org), eq(schema.priceCostAuthorization.inventoryItemId, id)));
    expect(filas).toHaveLength(1);
    expect(filas[0]!.revokedAt).not.toBeNull();
    const audit = await db().select().from(schema.authorizationAudit).where(and(eq(schema.authorizationAudit.organizationId, org), eq(schema.authorizationAudit.action, "precio.autorizacion_revocada")));
    expect(audit.length).toBeGreaterThanOrEqual(1);
    // Cambio real de costo también revoca.
    await autorizarPrecioBajoCosto({ organizationId: org, itemId: id, actorUserId: actor, reason: "Nueva", reference: ref(id, 8000, 9000) });
    expect(await tieneAutorizacionPrecioVigente(db(), org, id, 8000, 9000)).toBe(true);
    await updateInventoryItem({ organizationId: org, itemId: id, patch: { costMinor: 9500 }, actorUserId: actor });
    expect(await tieneAutorizacionPrecioVigente(db(), org, id, 8000, 9000)).toBe(false);
    // Otra organización no ve ni autoriza.
    const org2 = await organizacion();
    expect(await autorizarPrecioBajoCosto({ organizationId: org2, itemId: id, actorUserId: actor, reason: "Ajena", reference: ref(id, 8000, 9500, org2) }))
      .toMatchObject({ ok: false, reason: "not_found" });
  });

  it("confirmación normal bajo costo exige autorización vigente; no duplica stock al fallar; margen cero/desconocido/cero no bloquean", async () => {
    const id = await item("P-CONF", 8000, 9000);
    const orderId = (await createDraftOrder({ organizationId: org, contactId: contact, currency: "MXN", lines: [{ inventoryItemId: id, quantity: 1 }] }))!.id;
    const fallo = await confirmOrder({ organizationId: org, orderId, actorUserId: actor });
    expect(fallo).toMatchObject({ ok: false, reason: "precio_requiere_autorizacion" });
    const rutaFallo = await confirmarRuta(new Request(`http://localhost/api/orders/${orderId}/confirm`, {
      method: "POST",
    }), { params: Promise.resolve({ id: orderId }) });
    expect(rutaFallo.status).toBe(409);
    const cuerpoFallo = await rutaFallo.json() as { error: { code: string; message: string } };
    expect(cuerpoFallo.error.code).toBe("precio_requiere_autorizacion");
    expect(cuerpoFallo.error.message).toMatch(/autorizacion|autorización/i);
    expect(cuerpoFallo.error.message).not.toMatch(/costo|margen|9000|8000|l[ií]nea|importe/i);
    const [orden] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, orderId));
    expect(orden?.status).toBe("borrador");
    expect(await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, orderId))).toHaveLength(0);
    await autorizarPrecioBajoCosto({ organizationId: org, itemId: id, actorUserId: actor, reason: "Autorizado", reference: ref(id, 8000, 9000) });
    expect(await confirmOrder({ organizationId: org, orderId, actorUserId: actor })).toMatchObject({ ok: true, changed: true });
    expect(await confirmOrder({ organizationId: org, orderId, actorUserId: actor })).toMatchObject({ ok: true, changed: false });
    expect(await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, orderId))).toHaveLength(1);
    const [it] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, id));
    expect(it?.stock).toBe(19);

    // Margen cero avisa, no bloquea.
    const ceroMargen = await item("P-CERO", 9000, 9000);
    const o2 = (await createDraftOrder({ organizationId: org, contactId: contact, currency: "MXN", lines: [{ inventoryItemId: ceroMargen, quantity: 1 }] }))!.id;
    expect(await confirmOrder({ organizationId: org, orderId: o2, actorUserId: actor })).toMatchObject({ ok: true, changed: true });
    // Costo desconocido no bloquea; costo 0 conocido no bloquea.
    const sin = await item("P-NULL", 8000, null);
    const o3 = (await createDraftOrder({ organizationId: org, contactId: contact, currency: "MXN", lines: [{ inventoryItemId: sin, quantity: 1 }] }))!.id;
    expect(await confirmOrder({ organizationId: org, orderId: o3, actorUserId: actor })).toMatchObject({ ok: true, changed: true });
    const costo0 = await item("P-0", 1000, 0);
    const o4 = (await createDraftOrder({ organizationId: org, contactId: contact, currency: "MXN", lines: [{ inventoryItemId: costo0, quantity: 1 }] }))!.id;
    expect(await confirmOrder({ organizationId: org, orderId: o4, actorUserId: actor })).toMatchObject({ ok: true, changed: true });
  });

  it("descuento en otra línea no enmascara precio normal; autorización de precio no cubre descuento", async () => {
    const a = await item("P-A", 10000, 5000);
    const b = await item("P-B", 8000, 9000);
    const promoA = newId("promoCode");
    await db().insert(schema.promoCode).values({
      id: promoA, organizationId: org, code: "AUTO-A", codeKey: "AUTO-A", kind: "percent",
      percentBps: 2000, appliesToAll: false, active: true, timeZone: "UTC", origin: "automatica",
    });
    await db().insert(schema.promoCodeItem).values({ promoId: promoA, organizationId: org, inventoryItemId: a });
    const orderId = (await createDraftOrder({ organizationId: org, contactId: contact, currency: "MXN", lines: [
      { inventoryItemId: a, quantity: 1 }, { inventoryItemId: b, quantity: 1 },
    ] }))!.id;
    const prev = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!prev || prev.status !== "valida") throw new Error("Preview esperada");
    expect(await confirmOrder({ organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prev.previewToken }))
      .toMatchObject({ ok: false, reason: "precio_requiere_autorizacion" });
    await autorizarPrecioBajoCosto({ organizationId: org, itemId: b, actorUserId: actor, reason: "B autorizada", reference: ref(b, 8000, 9000) });
    expect(await confirmOrder({ organizationId: org, orderId, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prev.previewToken }))
      .toMatchObject({ ok: true, changed: true });

    // Autorización de precio normal no cubre un descuento que agrava la pérdida.
    const c = await item("P-C", 8000, 9000);
    await autorizarPrecioBajoCosto({ organizationId: org, itemId: c, actorUserId: actor, reason: "Precio normal", reference: ref(c, 8000, 9000) });
    const promoId = newId("promoCode");
    await db().insert(schema.promoCode).values({
      id: promoId, organizationId: org, code: "AUTO-C", codeKey: "AUTO-C", kind: "percent",
      percentBps: 2000, appliesToAll: true, active: true, timeZone: "UTC", origin: "automatica",
    });
    const o2 = (await createDraftOrder({ organizationId: org, contactId: contact, currency: "MXN", lines: [{ inventoryItemId: c, quantity: 1 }] }))!.id;
    const prevC = await previewDeBorrador(db(), org, { id: o2, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    if (!prevC || prevC.status !== "valida") throw new Error("Preview esperada");
    expect(await confirmOrder({ organizationId: org, orderId: o2, actorUserId: actor, puedeAutorizarBajoCosto: false, promoToken: prevC.previewToken }))
      .toMatchObject({ ok: false, reason: "promo_requiere_autorizacion" });
    expect(await confirmOrder({ organizationId: org, orderId: o2, actorUserId: actor, puedeAutorizarBajoCosto: true, motivoAutorizacion: "Descuento puntual", promoToken: prevC.previewToken }))
      .toMatchObject({ ok: true, changed: true });
  });

  it("CSV que cambia el precio revoca la autorización vigente", async () => {
    const id = await item("P-CSV", 8000, 9000);
    await autorizarPrecioBajoCosto({ organizationId: org, itemId: id, actorUserId: actor, reason: "CSV inicial", reference: ref(id, 8000, 9000) });
    const csv = await exportarCatalogoCsv(org);
    const cambiado = csv.replace(",80.00,", ",75.00,");
    expect(cambiado).not.toBe(csv);
    const r = await aplicarImportacion({ organizationId: org, actorUserId: actor, csv: cambiado, actualizarExistentes: true });
    expect(r.ok).toBe(true);
    expect(await tieneAutorizacionPrecioVigente(db(), org, id, 8000, 9000)).toBe(false);
  });

  it("no expone costos ni estados a quien no autoriza; el autorizado sin costos recibe estado neutro y puede autorizar", async () => {
    const id = await item("P-NEUTRO", 7100, 7300);
    const normal = await item("P-NORMAL", 5000, 3000);
    const pedir = (query = "") => listarInventario(new Request(`http://localhost/api/inventory${query}`));

    // Con costos (propietario): ve costo y estado completo; el filtro cuenta solo pérdidas del catálogo.
    m.sesion = { organizationId: org, userId: actor, role: "owner", efectivos: null };
    const conCostos = await (await pedir("?pagina=1&limit=24&perdida=true")).json();
    expect(conCostos.items.map((i: { id: string }) => i.id)).toEqual([id]);
    expect(conCostos.total).toBe(1);
    expect(conCostos.totalGeneral).toBe(2);
    expect(conCostos.items[0].costMinor).toBe(7300);

    // Sin permiso de autorizar (admin legado): no hay priceAuthorization, y perdida sin costos es 403.
    m.sesion = { organizationId: org, userId: actor, role: "admin", efectivos: null };
    const sinAuth = await (await pedir()).json();
    expect(sinAuth.items.every((i: { priceAuthorization?: unknown }) => !("priceAuthorization" in i))).toBe(true);
    const todos = await pedir();
    expect(todos.status).toBe(200);
    m.sesion = {
      organizationId: org, userId: actor, role: "member",
      efectivos: {
        organizationId: org, userId: actor, miembroId: null, membresiaVigenteId: null, rolBase: "member",
        perfil: "admin", modulos: { pedidos: true, agenda: false, api: false }, credencial: null, detalle: [],
        permitidos: ["pedidos.ver", "pedidos.operar", "inventario.ver", "inventario.precios", "inventario.catalogo", "promociones.aplicar", "pedidos.autorizar_bajo_costo"],
      },
    };
    const filtroSinCostos = await pedir("?pagina=1&limit=24&perdida=true");
    expect(filtroSinCostos.status).toBe(403);
    const neutroResp = await pedir("?pagina=1&limit=24");
    expect(neutroResp.status).toBe(200);
    const neutro = await neutroResp.json();
    expect(neutro.items).toHaveLength(2);
    const fila = neutro.items.find((i: { id: string }) => i.id === id);
    const normalFila = neutro.items.find((i: { id: string }) => i.id === normal);
    expect(fila.costMinor).toBeUndefined();
    expect(normalFila.priceAuthorization).toMatchObject({ requerida: false, vigente: false, referencia: null });
    expect(fila.priceAuthorization).toMatchObject({ requerida: true, vigente: false });
    expect(typeof fila.priceAuthorization.referencia).toBe("string");
    expect(JSON.stringify(neutro)).not.toMatch(/7300|"costMinor"|margen|"motivo"/i);

    // Puede autorizar con la referencia opaca aunque no vea costos; el estado sigue neutro y sin importes.
    const ruta = await autorizarRuta(req(id, { motivo: "Autorización neutra", referencia: fila.priceAuthorization.referencia }), params(id));
    expect(ruta.status).toBe(201);
    const cuerpo = await ruta.json();
    expect(JSON.stringify(cuerpo)).not.toMatch(/7300|7100|cost|margen/i);
    const despues = await (await pedir("?pagina=1&limit=24")).json();
    const filaDespues = despues.items.find((i: { id: string }) => i.id === id);
    expect(filaDespues.priceAuthorization).toEqual({ requerida: true, vigente: true, referencia: fila.priceAuthorization.referencia });
    expect(filaDespues.costMinor).toBeUndefined();
    expect(JSON.stringify(filaDespues)).not.toMatch(/7300|"motivo"|margen/i);
  });
});
