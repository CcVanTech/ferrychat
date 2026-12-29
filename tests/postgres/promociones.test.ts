import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listarPromosRuta, POST as crearPromoRuta } from "@/app/api/promos/route";
import { PATCH as editarPromoRuta, DELETE as eliminarPromoRuta } from "@/app/api/promos/[id]/route";
import { PUT as aplicarPromoRuta } from "@/app/api/orders/[id]/promo/route";
import { POST as confirmarRuta } from "@/app/api/orders/[id]/confirm/route";
import { PATCH as estadoRuta } from "@/app/api/orders/[id]/status/route";
import { GET as detalleRuta } from "@/app/api/orders/[id]/route";
import { POST as abonarRuta } from "@/app/api/orders/[id]/payments/route";
import { GET as inventarioRuta } from "@/app/api/inventory/route";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { createDraftOrder } from "@/server/orders/service";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let org1: string;
let org2: string;
let userId: string;
let contact1: string;
let contact2: string;

function sesion(role: string, org = org1) {
  vi.mocked(requireSession).mockResolvedValue({ organizationId: org, userId, role });
}

beforeEach(async () => {
  org1 = await organizacion();
  org2 = await organizacion();
  userId = await usuario();
  contact1 = await contacto(org1);
  contact2 = await contacto(org2);
  sesion("owner");
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (endpoint: string, method = "GET", body?: object) => new Request(`http://localhost/api/${endpoint}`, {
  method,
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  headers: { "Content-Type": "application/json" },
});

async function jsonError(r: Response, status: number, code: string) {
  expect(r.status).toBe(status);
  const data = await r.json() as { error?: { code?: string; message?: string; details?: Record<string, unknown> } };
  expect(data.error?.code).toBe(code);
  return data;
}

async function crearItem(org: string, sku: string, priceMinor: number, taxRateBps: number | null, stock = 10_000, familyId: string | null = null) {
  const id = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id, organizationId: org, sku, name: `Producto ${sku}`, unit: "pieza",
    priceMinor, taxRateBps, stock, familyId,
  });
  return id;
}

async function crearFamilia(org: string, id: string, name: string, parentId: string | null) {
  await db().insert(schema.inventoryFamily).values({ id, organizationId: org, name, nameKey: name.toLowerCase(), parentId });
  return id;
}

function datosPromo(over: Record<string, unknown> = {}) {
  return {
    code: "OBRA10", kind: "percent", percentBps: 1000,
    appliesToAll: true, itemIds: [], familyIds: [],
    timeZone: "UTC", ...over,
  };
}

async function crearPromoApi(over: Record<string, unknown> = {}, role = "owner") {
  sesion(role);
  return crearPromoRuta(req("promos", "POST", datosPromo(over)));
}

async function promoOk(over: Record<string, unknown> = {}): Promise<{ id: string; code: string }> {
  const r = await crearPromoApi(over);
  expect(r.status).toBe(201);
  const data = await r.json() as { promo: { id: string; code: string } };
  return data.promo;
}

async function borrador(lines: Array<{ inventoryItemId: string; quantity: number }>, currency = "USD", org = org1, contactId = contact1) {
  const pedido = await createDraftOrder({ organizationId: org, contactId, currency, lines });
  if (!pedido) throw new Error("No se creó el borrador");
  return pedido.id;
}

async function detalle(id: string, role = "owner", org = org1) {
  sesion(role, org);
  const r = await detalleRuta(req(`orders/${id}`), params(id));
  expect(r.status).toBe(200);
  return r.json() as Promise<{
    order: { status: string; promoCode: string | null; discountMinor: number; subtotalMinor: number; taxMinor: number; totalMinor: number };
    lines: Array<{ id: string; lineDiscountMinor: number; lineSubtotalMinor: number; lineTaxMinor: number }>;
    payments: Array<{ id: string; amountMinor: number; voidedAt: string | null }>;
    promo: {
      preview: null | { status: "valida" | "invalida"; code: string; motivo?: string; previewToken?: string; subtotalMinor?: number; discountMinor?: number; taxMinor?: number; totalMinor?: number; lines?: Array<{ inventoryItemId: string; eligible: boolean; discountMinor: number }> };
      redemptions: Array<{ id: string; code: string; status: string; releaseReason: string | null; discountMinor: number; totalMinor: number; cycle: number; lines: Array<{ discountMinor: number }> }>;
    };
  }>;
}

async function aplicar(id: string, code: string | null, role = "owner", org = org1) {
  sesion(role, org);
  return aplicarPromoRuta(req(`orders/${id}/promo`, "PUT", { code }), params(id));
}

async function confirmar(id: string, promoToken?: string, role = "owner", org = org1) {
  sesion(role, org);
  return confirmarRuta(req(`orders/${id}/confirm`, "POST", promoToken ? { promoToken } : undefined), params(id));
}

async function cambiarEstado(id: string, body: object, role = "owner", org = org1) {
  sesion(role, org);
  return estadoRuta(req(`orders/${id}/status`, "PATCH", body), params(id));
}

async function tokenDePreviewAplicada(id: string, code: string, role = "owner", org = org1) {
  const r = await aplicar(id, code, role, org);
  expect(r.status).toBe(200);
  const data = await r.json() as Awaited<ReturnType<typeof detalle>>;
  expect(data.promo.preview?.status).toBe("valida");
  return data.promo.preview!.previewToken!;
}

describe("094 — elegibilidad, alcance dinámico y administración", () => {
  it("cubre productos directos y ramas de 6 niveles sin duplicar y refleja altas y traslados", async () => {
    const raiz = await crearFamilia(org1, "fam_raiz", "Raíz", null);
    const pintura = await crearFamilia(org1, "fam_pintura", "Pintura", raiz);
    const interior = await crearFamilia(org1, "fam_interior", "Interior", pintura);
    const muros = await crearFamilia(org1, "fam_muros", "Muros", interior);
    const lavable = await crearFamilia(org1, "fam_lavable", "Lavable", muros);
    const sexto = await crearFamilia(org1, "fam_sexto", "Sexto", lavable);
    const hermana = await crearFamilia(org1, "fam_hermana", "Hermana", raiz);
    const enLavable = await crearItem(org1, "SKU-LAV", 1000, 1600, 10, lavable);
    const enSexto = await crearItem(org1, "SKU-SEX", 2000, 1600, 10, sexto);
    const enPintura = await crearItem(org1, "SKU-PIN", 3000, 1600, 10, pintura);
    const enHermana = await crearItem(org1, "SKU-HER", 4000, 0, 10, hermana);
    const sinFamilia = await crearItem(org1, "SKU-SIN", 5000, 0, 10, null);
    const promo = await promoOk({
      code: "obra 10", appliesToAll: false, familyIds: [pintura, interior], itemIds: [sinFamilia],
    });
    expect(promo.code).toBe("OBRA10");
    const pedido = await borrador([
      { inventoryItemId: enLavable, quantity: 1 }, { inventoryItemId: enSexto, quantity: 1 },
      { inventoryItemId: enPintura, quantity: 1 }, { inventoryItemId: enHermana, quantity: 1 },
      { inventoryItemId: sinFamilia, quantity: 1 },
    ]);
    const r = await aplicar(pedido, "obra 10");
    expect(r.status).toBe(200);
    const d = await r.json() as Awaited<ReturnType<typeof detalle>>;
    const preview = d.promo.preview;
    expect(preview?.status).toBe("valida");
    if (preview?.status !== "valida") return;
    expect(preview.lines?.map((l) => l.eligible)).toEqual([true, true, true, false, true]);
    expect(preview.discountMinor).toBe(100 + 200 + 300 + 500);
    expect(preview.subtotalMinor).toBe(15_000);
    // IVA después del descuento por línea: 16 % de (900 + 1800 + 2700) = 864; total = 15000 - 1100 + 864.
    expect(preview.taxMinor).toBe(864);
    expect(preview.totalMinor).toBe(15_000 - 1100 + 864);

    // Alta posterior dentro de la rama: entra sin editar la promoción.
    const nuevo = await crearItem(org1, "SKU-NUEVO", 700, 0, 10, sexto);
    const pedido2 = await borrador([{ inventoryItemId: nuevo, quantity: 2 }]);
    const r2 = await aplicar(pedido2, "OBRA10");
    expect(r2.status).toBe(200);
    expect((await r2.json() as Awaited<ReturnType<typeof detalle>>).promo.preview).toMatchObject({
      status: "valida", subtotalMinor: 1400, discountMinor: 140,
    });

    // Trasladar el artículo fuera de la rama cambia la siguiente evaluación.
    await db().update(schema.inventoryItem).set({ familyId: hermana }).where(eq(schema.inventoryItem.id, enSexto));
    const trasladado = await detalle(pedido);
    expect(trasladado.promo.preview).toMatchObject({ status: "valida" });
    const trasladadoPreview = trasladado.promo.preview;
    if (trasladadoPreview?.status === "valida") {
      expect(trasladadoPreview.lines?.find((l) => l.inventoryItemId === enSexto)?.eligible).toBe(false);
      expect(trasladadoPreview.discountMinor).toBe(100 + 300 + 500);
    }
    // Un artículo en el propio nodo seleccionado está cubierto.
    expect(trasladadoPreview?.status).toBe("valida");
  });

  it("aplica la unión de reglas una sola vez y excluye al hermano cuando solo se selecciona un nodo", async () => {
    const raiz = await crearFamilia(org1, "r", "Raíz", null);
    const rama = await crearFamilia(org1, "a", "Rama", raiz);
    const hija = await crearFamilia(org1, "b", "Hija", rama);
    const hermana = await crearFamilia(org1, "h", "Hermana", raiz);
    const item = await crearItem(org1, "SKU-A", 10_000, null, 10, hija);
    const itemHermana = await crearItem(org1, "SKU-H", 10_000, null, 10, hermana);
    await promoOk({ appliesToAll: false, itemIds: [item], familyIds: [rama, hija] });
    const p = await borrador([{ inventoryItemId: item, quantity: 1 }, { inventoryItemId: itemHermana, quantity: 1 }]);
    const r = await aplicar(p, "OBRA10");
    const d = await r.json() as Awaited<ReturnType<typeof detalle>>;
    expect(d.promo.preview).toMatchObject({ status: "valida", discountMinor: 1000, subtotalMinor: 20_000 });
  });

  it("valida roles, unicidad normalizada, edición, pausa, baja y aislamiento", async () => {
    const item = await crearItem(org1, "SKU-1", 1000, null);
    const ajeno = await crearItem(org2, "SKU-2", 1000, null);
    const famAjeno = await crearFamilia(org2, "fam_otra", "Ajena", null);
    await jsonError(await crearPromoApi({ code: "OBRA10" }, "member"), 403, "forbidden");
    await jsonError(await crearPromoApi({ code: "OBRA10", appliesToAll: false, itemIds: [ajeno] }), 422, "seleccion_invalida");
    await jsonError(await crearPromoApi({ code: "OBRA10", appliesToAll: false, familyIds: [famAjeno] }), 422, "seleccion_invalida");
    await jsonError(await crearPromoApi({ code: "X" }), 422, "invalid_body");
    await jsonError(await crearPromoApi({ kind: "percent", percentBps: 0 }), 422, "invalid_body");
    await jsonError(await crearPromoApi({ validFrom: "2026-12-22", validTo: "2026-12-21" }), 422, "invalid_body");
    await jsonError(await crearPromoApi({ timeZone: "Inventada/No" }), 422, "invalid_body");
    const promo = await promoOk({ code: "obra 10" });
    await jsonError(await crearPromoApi({ code: "OBRA10" }), 409, "codigo_existe");

    // GET: cualquier miembro consulta; mutaciones directas siguen prohibidas.
    sesion("member");
    const lista = await listarPromosRuta();
    expect(lista.status).toBe(200);
    expect((await lista.json() as { promos: Array<{ id: string; code: string }> }).promos.map((p) => p.code)).toEqual(["OBRA10"]);
    await jsonError(await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { active: false }), params(promo.id)), 403, "forbidden");
    await jsonError(await eliminarPromoRuta(req(`promos/${promo.id}`, "DELETE"), params(promo.id)), 403, "forbidden");
    // Otra organización no ve ni edita el código ajeno.
    sesion("owner", org2);
    expect((await (await listarPromosRuta()).json() as { promos: unknown[] }).promos).toEqual([]);
    await jsonError(await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { active: false }), params(promo.id)), 404, "not_found");
    await jsonError(await eliminarPromoRuta(req(`promos/${promo.id}`, "DELETE"), params(promo.id)), 404, "not_found");
    const pedidoAjeno = await borrador([{ inventoryItemId: ajeno, quantity: 1 }], "USD", org2, contact2);
    await jsonError(await aplicar(pedidoAjeno, "OBRA10", "owner", org2), 422, "promo_invalida");

    // Editar: pausa/reactiva, alcance, y unicidad al cambiar el código.
    sesion("owner");
    const o1 = await crearPromoApi({ code: "OTRO" });
    expect(o1.status).toBe(201);
    const otro = (await o1.json() as { promo: { id: string } }).promo;
    await jsonError(await editarPromoRuta(req(`promos/${otro.id}`, "PATCH", { code: "OBRA10" }), params(otro.id)), 409, "codigo_existe");
    const editada = await editarPromoRuta(req(`promos/${otro.id}`, "PATCH", { active: false, appliesToAll: false, itemIds: [item] }), params(otro.id));
    expect(editada.status).toBe(200);
    expect((await editada.json() as { promo: { active: boolean; itemIds: string[]; appliesToAll: boolean } }).promo).toMatchObject({
      active: false, itemIds: [item], appliesToAll: false,
    });
    // Sin historial sí se puede eliminar; con historial se conserva.
    const del = await eliminarPromoRuta(req(`promos/${otro.id}`, "DELETE"), params(otro.id));
    expect(del.status).toBe(200);
    expect((await listarPromosRuta().then((r) => r.json()) as { promos: Array<{ code: string }> }).promos.map((p) => p.code)).toEqual(["OBRA10"]);

    // Código pausado no se aplica y explica el motivo; reactivar lo vuelve usable.
    await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { active: false }), params(promo.id));
    const pedido = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    sesion("member");
    const rechazo = await jsonError(await aplicar(pedido, "OBRA10", "member"), 422, "promo_invalida");
    expect(rechazo.error?.details?.motivo).toBe("pausada");
    await jsonError(await aplicar(pedido, "NO-EXISTE", "member"), 422, "promo_invalida");
    await jsonError(await aplicar(pedido, "OBRA10", "owner", org2), 404, "not_found");
    sesion("owner");
    await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { active: true }), params(promo.id));
    const ok = await aplicar(pedido, "obra10", "member");
    expect(ok.status).toBe(200);

    // Bandera apagada: todas las superficies responden 404.
    vi.stubEnv("PEDIDOS", "");
    expect((await crearPromoRuta(req("promos", "POST", datosPromo({ code: "APAGADO" })))).status).toBe(404);
    expect((await listarPromosRuta()).status).toBe(404);
    expect((await inventarioRuta(new Request("http://localhost/api/inventory"))).status).toBe(404);
    expect((await aplicar(pedido, "OBRA10")).status).toBe(404);
    expect((await confirmar(pedido, "token")).status).toBe(404);
    vi.stubEnv("PEDIDOS", "on");
  });
});

describe("094 — importes, moneda y snapshot al confirmar", () => {
  it("P-06: fijo MXN 3,33 sobre IVA mixto se reparte 222/111/0 y congela el desglose", async () => {
    const item1 = await crearItem(org1, "L-1001", 1001, 1600);
    const item2 = await crearItem(org1, "L-500", 500, 0);
    const item3 = await crearItem(org1, "L-499", 499, 1600);
    await promoOk({
      code: "FIJO333", kind: "fixed", percentBps: null, fixedValueMinor: 333, currency: "MXN",
      appliesToAll: false, itemIds: [item1, item2],
    });
    const pedido = await borrador([
      { inventoryItemId: item1, quantity: 1 }, { inventoryItemId: item2, quantity: 1 },
      { inventoryItemId: item3, quantity: 1 },
    ], "MXN");
    const token = await tokenDePreviewAplicada(pedido, "FIJO333");
    const d = await detalle(pedido);
    expect(d.promo.preview).toMatchObject({
      status: "valida", subtotalMinor: 2000, discountMinor: 333, taxMinor: 205, totalMinor: 1872,
      lines: [
        { inventoryItemId: item1, eligible: true, discountMinor: 222 },
        { inventoryItemId: item2, eligible: true, discountMinor: 111 },
        { inventoryItemId: item3, eligible: false, discountMinor: 0 },
      ],
    });
    // La vista previa no consume cupo ni toca el pedido.
    expect((await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, pedido))).length).toBe(0);
    expect((await detalle(pedido)).order).toMatchObject({ status: "borrador", discountMinor: 0, totalMinor: 0 });

    const r = await confirmar(pedido, token);
    expect(r.status).toBe(200);
    const confirmado = await r.json() as { detalle: Awaited<ReturnType<typeof detalle>> };
    expect(confirmado.detalle.order).toMatchObject({
      status: "confirmado", subtotalMinor: 2000, discountMinor: 333, taxMinor: 205, totalMinor: 1872,
      promoCode: "FIJO333",
    });
    const porItem = new Map(confirmado.detalle.lines.map((l) => [l.id, l]));
    const lineasDb = await db().select().from(schema.customerOrderLine).where(eq(schema.customerOrderLine.orderId, pedido));
    const linea1 = lineasDb.find((l) => l.inventoryItemId === item1)!;
    const linea2 = lineasDb.find((l) => l.inventoryItemId === item2)!;
    const linea3 = lineasDb.find((l) => l.inventoryItemId === item3)!;
    expect([linea1.lineDiscountMinor, linea2.lineDiscountMinor, linea3.lineDiscountMinor]).toEqual([222, 111, 0]);
    expect([linea1.lineSubtotalMinor, linea2.lineSubtotalMinor, linea3.lineSubtotalMinor]).toEqual([1001, 500, 499]);
    expect([linea1.lineTaxMinor, linea2.lineTaxMinor, linea3.lineTaxMinor]).toEqual([125, 0, 80]);
    expect([linea1.lineDiscountMinor, linea2.lineDiscountMinor, linea3.lineDiscountMinor].reduce((a, b) => a + b, 0)).toBe(333);
    expect(porItem.size).toBe(3);

    // Repetir confirmación no duplica canje ni movimientos.
    const repetida = await confirmar(pedido, token);
    expect(repetida.status).toBe(200);
    expect((await repetida.json() as { changed: boolean }).changed).toBe(false);
    expect((await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, pedido))).length).toBe(1);

    // Fijo MXN en pedido USD: incompatible sin FX ni mutación.
    const enUsd = await borrador([{ inventoryItemId: item1, quantity: 1 }], "USD");
    const rUsd = await aplicar(enUsd, "FIJO333");
    const errorUsd = await jsonError(rUsd, 422, "promo_invalida");
    expect(errorUsd.error?.details?.motivo).toBe("moneda_incompatible");
    expect((await detalle(enUsd)).order).toMatchObject({ promoCode: null, status: "borrador" });
    // Fijo USD 5,00 sí aplica a pedido USD y un pedido en MXN no.
    await promoOk({ code: "FIJO500", kind: "fixed", percentBps: null, fixedValueMinor: 500, currency: "USD" });
    const pUsd = await borrador([{ inventoryItemId: item1, quantity: 1 }], "USD");
    const okUsd = await aplicar(pUsd, "FIJO500");
    expect(okUsd.status).toBe(200);
    expect((await okUsd.json() as Awaited<ReturnType<typeof detalle>>).promo.preview).toMatchObject({
      status: "valida", discountMinor: 500, totalMinor: 1001 - 500 + Math.round((1001 - 500) * 0.16),
    });
    await jsonError(await aplicar(pedido, "FIJO500"), 409, "pedido_no_borrador");
  });

  it("P-05 y P-07: porcentaje, centavos, orden estable e IVA con mitad hacia arriba", async () => {
    const a = await crearItem(org1, "SKU-B", 2960, 0);
    const b = await crearItem(org1, "SKU-C", 4440, 0);
    await promoOk({ code: "DIEZ", percentBps: 1000 });
    const p1 = await borrador([{ inventoryItemId: a, quantity: 1 }, { inventoryItemId: b, quantity: 1 }]);
    const d1 = await (await aplicar(p1, "DIEZ")).json() as Awaited<ReturnType<typeof detalle>>;
    expect(d1.promo.preview).toMatchObject({ status: "valida", discountMinor: 740, subtotalMinor: 7400, totalMinor: 6660 });
    const p2 = await borrador([{ inventoryItemId: b, quantity: 1 }]);
    const d2 = await (await aplicar(p2, "DIEZ")).json() as Awaited<ReturnType<typeof detalle>>;
    expect(d2.promo.preview).toMatchObject({ status: "valida", discountMinor: 444 });

    const x = await crearItem(org1, "SKU-X", 100, 0);
    const y = await crearItem(org1, "SKU-Y", 1, 0);
    const z = await crearItem(org1, "SKU-Z", 1, 0);
    await promoOk({ code: "CIENTOUNO", kind: "fixed", percentBps: null, fixedValueMinor: 101, currency: "USD" });
    const p3 = await borrador([
      { inventoryItemId: z, quantity: 1 }, { inventoryItemId: x, quantity: 1 }, { inventoryItemId: y, quantity: 1 },
    ]);
    const d3 = await (await aplicar(p3, "CIENTOUNO")).json() as Awaited<ReturnType<typeof detalle>>;
    expect(d3.promo.preview?.status).toBe("valida");
    const lineas3 = d3.promo.preview?.status === "valida" ? d3.promo.preview.lines! : [];
    // Desempate por inventoryItemId estable (SKU-X recibe 99, SKU-Y y SKU-Z 1 cada uno).
    expect(lineas3.find((l) => l.inventoryItemId === x)?.discountMinor).toBe(99);
    expect(lineas3.find((l) => l.inventoryItemId === y)?.discountMinor).toBe(1);
    expect(lineas3.find((l) => l.inventoryItemId === z)?.discountMinor).toBe(1);
    expect(d3.promo.preview).toMatchObject({ subtotalMinor: 102, discountMinor: 101, totalMinor: 1 });

    const mitad = await crearItem(org1, "SKU-MITAD", 25, 1000);
    await promoOk({ code: "MITAD", kind: "fixed", percentBps: null, fixedValueMinor: 0 + 1, currency: "USD", appliesToAll: false, itemIds: [mitad], active: false });
    // Fijo 1 sobre base 25: neto 24, IVA 10 % de 24 = 2,4 → 2 (mitad exacta se prueba en puro).
    const p4 = await borrador([{ inventoryItemId: mitad, quantity: 1 }]);
    const promoMitad = await promoOk({ code: "CERO", kind: "percent", percentBps: 100, appliesToAll: false, itemIds: [mitad] });
    // 1 % de 25 = 0,25 → redondea a 0: no se canjea sin beneficio.
    const rechazoCero = await jsonError(await aplicar(p4, "CERO"), 422, "promo_invalida");
    expect(rechazoCero.error?.details?.motivo).toBe("sin_beneficio");
    expect(promoMitad.code).toBe("CERO");
    // 40 % de 25 = 10; neto 15; IVA 10 % = 1,5 → mitad hacia arriba = 2.
    const cuarenta = await promoOk({ code: "CUARENTA", percentBps: 4000, appliesToAll: false, itemIds: [mitad] });
    expect(cuarenta.code).toBe("CUARENTA");
    const d4 = await (await aplicar(p4, "CUARENTA")).json() as Awaited<ReturnType<typeof detalle>>;
    expect(d4.promo.preview).toMatchObject({ status: "valida", subtotalMinor: 25, discountMinor: 10, taxMinor: 2, totalMinor: 17 });
  });
});

describe("094 — último cupo, carreras, fallo de stock y revisión material", () => {
  it("solo una de dos confirmaciones simultáneas consume el último cupo y reintentar no duplica", async () => {
    const item = await crearItem(org1, "SKU-UNO", 1000, 0, 100);
    await promoOk({ code: "ULTIMO", maxUses: 1 });
    const p1 = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const p2 = await borrador([{ inventoryItemId: item, quantity: 2 }]);
    const t1 = await tokenDePreviewAplicada(p1, "ULTIMO");
    const t2 = await tokenDePreviewAplicada(p2, "ULTIMO");
    const [r1, r2] = await Promise.all([confirmar(p1, t1), confirmar(p2, t2)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    const perdedor = r1.status === 409 ? r1 : r2;
    const error = await jsonError(perdedor, 409, "promo_invalida");
    expect(error.error?.details?.motivo).toBe("agotado");
    expect(error.error?.details?.promo).toMatchObject({ status: "invalida", motivo: "agotado" });
    const ganador = r1.status === 200 ? p1 : p2;
    const canjes = await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.organizationId, org1));
    expect(canjes).toHaveLength(1);
    expect(canjes[0]!.status).toBe("activo");
    expect(canjes[0]!.orderId).toBe(ganador);
    const perdedorId = r1.status === 409 ? p1 : p2;
    const perdido = await detalle(perdedorId);
    expect(perdido.order).toMatchObject({ status: "borrador", discountMinor: 0, totalMinor: 0 });
    expect(perdido.promo.preview).toMatchObject({ status: "invalida", motivo: "agotado" });
    const reintento = await confirmar(ganador, ganador === p1 ? t1 : t2);
    expect(reintento.status).toBe(200);
    expect((await reintento.json() as { changed: boolean }).changed).toBe(false);
    expect((await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.organizationId, org1))).length).toBe(1);
    const movimientos = await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, ganador));
    expect(movimientos).toHaveLength(1);
  });

  it("un fallo de stock no altera pedido ni canje y deja libre el último cupo", async () => {
    const item = await crearItem(org1, "SKU-POCO", 1000, 0, 1);
    const itemOk = await crearItem(org1, "SKU-OK", 1000, 0, 5);
    await promoOk({ code: "UNO", maxUses: 1 });
    const falla = await borrador([{ inventoryItemId: item, quantity: 2 }]);
    const bueno = await borrador([{ inventoryItemId: itemOk, quantity: 1 }]);
    const tFalla = await tokenDePreviewAplicada(falla, "UNO");
    const tBueno = await tokenDePreviewAplicada(bueno, "UNO");
    const rFalla = await confirmar(falla, tFalla);
    const err = await jsonError(rFalla, 409, "insufficient_stock");
    expect(err.error?.details?.items).toEqual([
      { sku: "SKU-POCO", name: "Producto SKU-POCO", disponible: 1, pedido: 2 },
    ]);
    expect((await detalle(falla)).order).toMatchObject({ status: "borrador", discountMinor: 0, totalMinor: 0 });
    expect(await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, falla))).toEqual([]);
    expect((await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, falla)))).toEqual([]);
    const stock = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, item));
    expect(stock[0]!.stock).toBe(1);
    const rBueno = await confirmar(bueno, tBueno);
    expect(rBueno.status).toBe(200);
    expect((await detalle(bueno)).order.status).toBe("confirmado");
  });

  it("un cambio material exige revisar; editar solo la red no bloquea; pausa/agotado invalidan", async () => {
    const item = await crearItem(org1, "SKU-REV", 1000, 0, 100);
    const promo = await promoOk({ code: "REVISA", network: "Instagram" });
    const pedido = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const token = await tokenDePreviewAplicada(pedido, "REVISA");

    // Cambio solo de red: no es material, el token revisado sigue valiendo.
    const red = await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { network: "WhatsApp" }), params(promo.id));
    expect(red.status).toBe(200);
    const okRed = await confirmar(pedido, token);
    expect(okRed.status).toBe(200);

    // Otro pedido: cambio de valor tras previsualizar exige nueva revisión.
    const pedido2 = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const token2 = await tokenDePreviewAplicada(pedido2, "REVISA");
    await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { percentBps: 2500 }), params(promo.id));
    const revision = await confirmar(pedido2, token2);
    const errRev = await jsonError(revision, 409, "promo_requiere_revision");
    const nueva = (errRev.error?.details?.promo as { status: string; previewToken: string; discountMinor: number });
    expect(nueva).toMatchObject({ status: "valida", discountMinor: 250 });
    expect(nueva.previewToken).not.toBe(token2);
    // No hay efectos parciales: sigue borrador y sin canje.
    expect((await detalle(pedido2)).order).toMatchObject({ status: "borrador", discountMinor: 0, totalMinor: 0 });
    expect(await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, pedido2))).toEqual([]);
    // Sin token también exige revisión; con el token nuevo, confirma con el valor nuevo.
    await jsonError(await confirmar(pedido2), 409, "promo_requiere_revision");
    const conNuevo = await confirmar(pedido2, nueva.previewToken);
    expect(conNuevo.status).toBe(200);
    expect((await detalle(pedido2)).order).toMatchObject({ status: "confirmado", discountMinor: 250, totalMinor: 750 });

    // Pausar después de previsualizar invalida la vista previa y no confirma.
    const pedido3 = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const token3 = await tokenDePreviewAplicada(pedido3, "REVISA");
    await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { active: false }), params(promo.id));
    const pausado = await jsonError(await confirmar(pedido3, token3), 409, "promo_invalida");
    expect(pausado.error?.details?.promo).toMatchObject({ status: "invalida", motivo: "pausada" });
    expect((await detalle(pedido3)).order.status).toBe("borrador");
    // Quitar el código permite confirmar sin descuento (no se descarta solo).
    const quitar = await aplicar(pedido3, null);
    expect(quitar.status).toBe(200);
    expect((await quitar.json() as Awaited<ReturnType<typeof detalle>>).order).toMatchObject({ promoCode: null, discountMinor: 0 });
    const sinCodigo = await confirmar(pedido3);
    expect(sinCodigo.status).toBe(200);
    expect((await detalle(pedido3)).order).toMatchObject({ status: "confirmado", discountMinor: 0, totalMinor: 1000 });
  });

  it("un cupo agotado entre vista previa y confirmación rechaza sin confirmar", async () => {
    const item = await crearItem(org1, "SKU-CUPO", 1000, 0, 100);
    await promoOk({ code: "CUPO", maxUses: 1 });
    const a = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const b = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const ta = await tokenDePreviewAplicada(a, "CUPO");
    const tb = await tokenDePreviewAplicada(b, "CUPO");
    expect((await confirmar(a, ta)).status).toBe(200);
    const r = await confirmar(b, tb);
    const err = await jsonError(r, 409, "promo_invalida");
    expect(err.error?.details?.promo).toMatchObject({ status: "invalida", motivo: "agotado" });
    expect((await detalle(b)).order).toMatchObject({ status: "borrador", discountMinor: 0, totalMinor: 0 });
    expect((await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, b)))).toEqual([]);
  });
});

describe("094 — reversión, abonos e histórico", () => {
  it("cancelar libera el uso una vez, conserva el snapshot y reabrir exige nuevo canje", async () => {
    const item = await crearItem(org1, "SKU-HIST", 1000, 1600, 10);
    const promo = await promoOk({ code: "HIST", maxUses: 2 });
    const pedido = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const token = await tokenDePreviewAplicada(pedido, "HIST");
    expect((await confirmar(pedido, token)).status).toBe(200);
    const original = await detalle(pedido);
    expect(original.order).toMatchObject({ status: "confirmado", discountMinor: 100, totalMinor: 1044 });
    expect(original.promo.redemptions[0]).toMatchObject({ status: "activo", code: "HIST", discountMinor: 100, totalMinor: 1044 });

    // Editar la promoción y el catálogo no cambia el histórico confirmado.
    await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { percentBps: 5000 }), params(promo.id));
    await db().update(schema.inventoryItem).set({ priceMinor: 5000, taxRateBps: 0 }).where(eq(schema.inventoryItem.id, item));
    const trasEditar = await detalle(pedido);
    expect(trasEditar.order).toMatchObject({ subtotalMinor: 1000, discountMinor: 100, taxMinor: 144, totalMinor: 1044 });
    expect(trasEditar.promo.redemptions[0]).toMatchObject({ discountMinor: 100, totalMinor: 1044 });
    expect(trasEditar.promo.redemptions[0]!.lines[0]!.discountMinor).toBe(100);

    // Cancelar (transición admitida) libera el cupo una sola vez y conserva histórico.
    const cancelado = await cambiarEstado(pedido, { status: "cancelado" });
    expect(cancelado.status).toBe(200);
    const repos = await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, pedido));
    expect(repos).toHaveLength(1);
    expect(repos[0]).toMatchObject({ status: "liberado", releaseReason: "cancelado" });
    expect(repos[0]!.releasedAt).not.toBeNull();
    const repetido = await cambiarEstado(pedido, { status: "cancelado" });
    expect(repetido.status).toBe(200);
    expect((await repos[0]!.releasedAt)?.getTime()).toBe((await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, pedido)))[0]!.releasedAt!.getTime());
    const despuesCancelar = await detalle(pedido);
    expect(despuesCancelar.order).toMatchObject({ status: "cancelado", subtotalMinor: 1000, discountMinor: 100, taxMinor: 144, totalMinor: 1044 });
    expect(despuesCancelar.promo.redemptions).toHaveLength(1);
    expect(despuesCancelar.promo.redemptions[0]).toMatchObject({ status: "liberado", releaseReason: "cancelado" });

    // El cupo quedó libre: otro pedido puede usarlo (con el valor nuevo de la promo).
    const otro = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const tokenOtro = await tokenDePreviewAplicada(otro, "HIST");
    const rOtro = await confirmar(otro, tokenOtro);
    expect(rOtro.status).toBe(200);
    expect((await detalle(otro)).order).toMatchObject({ discountMinor: 2500, totalMinor: 2500 });

    // Reabrir un cancelado no libera nada (ya no hay activo) y conserva el histórico.
    const reabrir = await cambiarEstado(pedido, { status: "borrador" });
    expect(reabrir.status).toBe(200);
    const borradorReabierto = await detalle(pedido);
    expect(borradorReabierto.order).toMatchObject({ status: "borrador", promoCode: "HIST" });
    expect(borradorReabierto.promo.redemptions).toHaveLength(1);
    expect(borradorReabierto.promo.redemptions[0]).toMatchObject({ status: "liberado", cycle: 0 });
    // Volver a confirmar con código requiere nueva vista previa y crea otro canje sin pisar el anterior.
    const tokenNuevo = await tokenDePreviewAplicada(pedido, "HIST");
    const reconfirmado = await confirmar(pedido, tokenNuevo);
    expect(reconfirmado.status).toBe(200);
    const canjes = await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, pedido));
    expect(canjes).toHaveLength(2);
    expect(canjes.map((c) => [c.cycle, c.status, c.discountMinor]).sort()).toEqual([[0, "liberado", 100], [1, "activo", 2500]]);
    // Con historial no se elimina; editar el código ya no se permite; el cupo no baja de usos activos.
    await jsonError(await eliminarPromoRuta(req(`promos/${promo.id}`, "DELETE"), params(promo.id)), 409, "con_historial");
    await jsonError(await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { code: "NUEVO" }), params(promo.id)), 409, "codigo_inmutable");
  });

  it("volver a borrador con abonos activos se bloquea; cancelar preserva abonos y libera el uso", async () => {
    const item = await crearItem(org1, "SKU-AB", 1000, 0, 10);
    await promoOk({ code: "ABONO", maxUses: 1 });
    const pedido = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const token = await tokenDePreviewAplicada(pedido, "ABONO");
    expect((await confirmar(pedido, token)).status).toBe(200);
    sesion("owner");
    const abono = await abonarRuta(req(`orders/${pedido}/payments`, "POST", { amountMinor: 300, method: "efectivo" }), params(pedido));
    expect(abono.status).toBe(201);
    await jsonError(await cambiarEstado(pedido, { status: "borrador" }), 409, "abonos_activos");
    // No se liberó el cupo al ser rechazada la transición.
    let canjes = await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, pedido));
    expect(canjes[0]).toMatchObject({ status: "activo" });
    const cancelado = await cambiarEstado(pedido, { status: "cancelado" });
    expect(cancelado.status).toBe(200);
    const cuerpo = await cancelado.json() as { abonadoAlCancelarMinor: number; detalle: Awaited<ReturnType<typeof detalle>> };
    expect(cuerpo.abonadoAlCancelarMinor).toBe(300);
    expect(cuerpo.detalle.order).toMatchObject({ status: "cancelado", totalMinor: 900, discountMinor: 100 });
    expect(cuerpo.detalle.payments).toHaveLength(1);
    canjes = await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, pedido));
    expect(canjes[0]).toMatchObject({ status: "liberado", releaseReason: "cancelado" });
    // Reabrir con abono activo sigue bloqueado.
    await jsonError(await cambiarEstado(pedido, { status: "borrador" }), 409, "abonos_activos");
    const pagos = (await db().select().from(schema.orderPayment).where(eq(schema.orderPayment.orderId, pedido)));
    expect(pagos).toHaveLength(1);
    expect(pagos[0]!.voidedAt).toBeNull();
  });

  it("cancelar un borrador sin canje no libera cupos ajenos ni altera stock", async () => {
    const item = await crearItem(org1, "SKU-BOR", 1000, 0, 5);
    await promoOk({ code: "PROPUESTA", maxUses: 2 });
    const conCanje = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const t = await tokenDePreviewAplicada(conCanje, "PROPUESTA");
    expect((await confirmar(conCanje, t)).status).toBe(200);
    const borradorConCodigo = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    expect((await aplicar(borradorConCodigo, "PROPUESTA")).status).toBe(200);
    const cancelado = await cambiarEstado(borradorConCodigo, { status: "cancelado" });
    expect(cancelado.status).toBe(200);
    const canjes = await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, borradorConCodigo));
    expect(canjes).toEqual([]);
    const activo = await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, conCanje));
    expect(activo[0]).toMatchObject({ status: "activo" });
    expect((await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, borradorConCodigo)))).toEqual([]);
  });
});

describe("094 — vuelta a borrador, cupo y carrera de cancelación", () => {
  it("volver a borrador desde confirmado libera el uso y limpia totales del borrador sin borrar histórico", async () => {
    const item = await crearItem(org1, "SKU-VOLVER", 1000, 1600, 10);
    const promo = await promoOk({ code: "VUELVE", maxUses: 3 });
    const pedido = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const token = await tokenDePreviewAplicada(pedido, "VUELVE");
    expect((await confirmar(pedido, token)).status).toBe(200);
    const vuelta = await cambiarEstado(pedido, { status: "borrador", desde: "confirmado" });
    expect(vuelta.status).toBe(200);
    const d = await detalle(pedido);
    expect(d.order).toMatchObject({ status: "borrador", discountMinor: 0, subtotalMinor: 0, taxMinor: 0, totalMinor: 0, promoCode: "VUELVE" });
    expect(d.promo.preview).toMatchObject({ status: "valida" });
    expect(d.promo.redemptions).toHaveLength(1);
    expect(d.promo.redemptions[0]).toMatchObject({ status: "liberado", releaseReason: "borrador", discountMinor: 100 });
    const lineas = await db().select().from(schema.customerOrderLine).where(eq(schema.customerOrderLine.orderId, pedido));
    expect(lineas[0]).toMatchObject({ lineDiscountMinor: 0, lineSubtotalMinor: 0, lineTaxMinor: 0 });

    // El cupo quedó libre tras la vuelta a borrador: dos pedidos nuevos lo usan.
    for (let i = 0; i < 2; i++) {
      const otro = await borrador([{ inventoryItemId: item, quantity: 1 }]);
      const tokenOtro = await tokenDePreviewAplicada(otro, "VUELVE");
      expect((await confirmar(otro, tokenOtro)).status).toBe(200);
    }
    // Con 2 usos activos no se puede reducir el cupo a 1.
    const rCupo = await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { maxUses: 1 }), params(promo.id));
    await jsonError(rCupo, 409, "cupo_menor_usos");
    const rIgual = await editarPromoRuta(req(`promos/${promo.id}`, "PATCH", { maxUses: 2 }), params(promo.id));
    expect(rIgual.status).toBe(200);
  });

  it("carrera entre cancelar el último cupo y confirmar otro pedido no deja nunca dos canjes activos ni errores 500", async () => {
    const item = await crearItem(org1, "SKU-CARRERA", 1000, 0, 10);
    await promoOk({ code: "CARRERA", maxUses: 1 });
    const a = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const b = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const ta = await tokenDePreviewAplicada(a, "CARRERA");
    const tb = await tokenDePreviewAplicada(b, "CARRERA");
    expect((await confirmar(a, ta)).status).toBe(200);
    // B ya no puede confirmar con el cupo lleno; se libera cancelando A a la vez.
    const [rCancel, rConfirm] = await Promise.all([
      cambiarEstado(a, { status: "cancelado" }),
      confirmar(b, tb),
    ]);
    expect(rCancel.status).toBe(200);
    expect([200, 409]).toContain(rConfirm.status);
    const activos = await db().select().from(schema.promoRedemption)
      .where(and(eq(schema.promoRedemption.organizationId, org1), eq(schema.promoRedemption.status, "activo")));
    expect(activos.length).toBeLessThanOrEqual(1);
    if (rConfirm.status === 409) {
      // Si la confirmación leyó el cupo antes de la liberación, reintentar tras liberar funciona.
      const reintento = await confirmar(b, tb);
      expect(reintento.status).toBe(200);
    }
    const activosFinal = await db().select().from(schema.promoRedemption)
      .where(and(eq(schema.promoRedemption.organizationId, org1), eq(schema.promoRedemption.status, "activo")));
    expect(activosFinal).toHaveLength(1);
    expect(activosFinal[0]!.orderId).toBe(b);
    const deA = await db().select().from(schema.promoRedemption).where(eq(schema.promoRedemption.orderId, a));
    expect(deA[0]).toMatchObject({ status: "liberado", releaseReason: "cancelado" });
  });
});

describe("094 — columna Promo en Inventario", () => {
  it("informa solo códigos activos, vigentes, con cupo y moneda compatible; no aplica nada", async () => {
    const item = await crearItem(org1, "SKU-PROMO", 1000, 0, 5);
    const item2 = await crearItem(org1, "SKU-SIN", 1000, 0, 5);
    const hoy = new Date();
    const ayer = new Date(hoy.getTime() - 86_400_000).toISOString().slice(0, 10);
    const manana = new Date(hoy.getTime() + 86_400_000).toISOString().slice(0, 10);
    await promoOk({ code: "ZETA", appliesToAll: false, itemIds: [item], network: "Instagram" });
    await promoOk({ code: "ALFA", appliesToAll: false, itemIds: [item], maxUses: 1 });
    await promoOk({ code: "PAUSADO", appliesToAll: true, active: false });
    await promoOk({ code: "FUTURO", appliesToAll: true, validFrom: manana });
    await promoOk({ code: "VENCIDO", appliesToAll: true, validTo: ayer });
    await promoOk({ code: "AGOTADO", appliesToAll: true, maxUses: 1 });
    await promoOk({ code: "OTRA-MONEDA", kind: "fixed", percentBps: null, fixedValueMinor: 100, currency: "MXN" });
    // Agotar AGOTADO con una confirmación real (usa su único cupo).
    const pAgotado = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const tAgotado = await tokenDePreviewAplicada(pAgotado, "AGOTADO");
    expect((await confirmar(pAgotado, tAgotado)).status).toBe(200);

    sesion("member");
    const r = await inventarioRuta(new Request("http://localhost/api/inventory"));
    expect(r.status).toBe(200);
    const data = await r.json() as { items: Array<{ id: string; promoCodes: string[] }> };
    const fila = data.items.find((i) => i.id === item)!;
    expect(fila.promoCodes).toEqual(["ALFA", "ZETA"]); // orden alfabético estable, sin el pausado/futuro/vencido/agotado/otra moneda
    expect(data.items.find((i) => i.id === item2)!.promoCodes).toEqual([]);

    // Agotar ALFA con un pedido deja de mostrarlo; cancelar libera y vuelve a mostrarlo.
    const p1 = await borrador([{ inventoryItemId: item, quantity: 1 }]);
    const t1 = await tokenDePreviewAplicada(p1, "ALFA");
    expect((await confirmar(p1, t1)).status).toBe(200);
    const trasUso = await (await inventarioRuta(new Request("http://localhost/api/inventory"))).json() as { items: Array<{ id: string; promoCodes: string[] }> };
    expect(trasUso.items.find((i) => i.id === item)!.promoCodes).toEqual(["ZETA"]);
    expect((await cambiarEstado(p1, { status: "cancelado" })).status).toBe(200);
    const trasCancelar = await (await inventarioRuta(new Request("http://localhost/api/inventory"))).json() as { items: Array<{ id: string; promoCodes: string[] }> };
    expect(trasCancelar.items.find((i) => i.id === item)!.promoCodes).toEqual(["ALFA", "ZETA"]);
    // El artículo con código no tiene ningún canje ni modificación por aparecer en la columna.
    expect((await detalle(p1)).order.status).toBe("cancelado");
    expect((await db().select().from(schema.customerOrder).where(and(eq(schema.customerOrder.organizationId, org1), eq(schema.customerOrder.contactId, contact1)))).length).toBe(2);
    vi.stubEnv("PEDIDOS", "on");
  });
});

describe("117 — validación de configuración nueva, fechas y claves internas", () => {
  it("rechaza alta solo con exclusiones sin fechas; acepta automática sin code y rechaza código sin code", async () => {
    const item = await crearItem(org1, "SKU-EXC", 1000, null);
    await jsonError(await crearPromoApi({
      code: "SOLO-EXC", excludeItemIds: [item],
    }), 422, "fechas_obligatorias");
    await jsonError(await crearPromoApi({
      code: "SOLO-EXC-FAM", excludeFamilyIds: ["ifam_x"], validFrom: "2026-12-01",
    }), 422, "fechas_obligatorias");

    // Código sin `code`: rechazo de validación.
    const { code: _codigo, ...sinCode } = datosPromo();
    await jsonError(await crearPromoRuta(req("promos", "POST", sinCode)), 422, "invalid_body");

    // Automática sin `code`: se genera una clave interna válida y no se muestra al cliente.
    const rAuto = await crearPromoRuta(req("promos", "POST", {
      ...sinCode, origin: "automatica", description: "Auto sin código",
      validFrom: "2026-12-01", validTo: "2027-01-31", perCustomerLimit: null,
    }));
    expect(rAuto.status).toBe(201);
    const { promo } = await rAuto.json() as { promo: { code: string; origin: string; perCustomerLimit: number | null } };
    expect(promo.origin).toBe("automatica");
    expect(promo.code).toMatch(/^AUT-[A-Z0-9]+$/);
    expect(promo.perCustomerLimit).toBeNull();
  });

  it("rechaza PATCH que borra fechas de una automática o convierte un código sin fechas; el heredado sigue intacto", async () => {
    const rAuto = await crearPromoRuta(req("promos", "POST", {
      origin: "automatica", description: "Auto con fechas", kind: "percent", percentBps: 1000,
      appliesToAll: true, itemIds: [], familyIds: [], timeZone: "UTC",
      validFrom: "2026-12-01", validTo: "2027-01-31",
    }));
    expect(rAuto.status).toBe(201);
    const auto = (await rAuto.json() as { promo: { id: string } }).promo;
    await jsonError(await editarPromoRuta(req(`promos/${auto.id}`, "PATCH", { validFrom: null, validTo: null }), params(auto.id)), 422, "fechas_obligatorias");
    await jsonError(await editarPromoRuta(req(`promos/${auto.id}`, "PATCH", { validTo: null }), params(auto.id)), 422, "fechas_obligatorias");

    // Un heredado sin configuración nueva puede conservar vigencia abierta al editarse.
    const heredado = await promoOk({ code: "HEREDADO-ABIERTO" });
    const editado = await editarPromoRuta(req(`promos/${heredado.id}`, "PATCH", { description: "Sigue abierto" }), params(heredado.id));
    expect(editado.status).toBe(200);
    expect((await editado.json() as { promo: { validFrom: string | null; validTo: string | null; perCustomerLimit: number | null; origin: string } }).promo).toMatchObject({
      validFrom: null, validTo: null, perCustomerLimit: null, origin: "codigo",
    });
    // Convertirlo a automática sin fechas sí exige fechas.
    await jsonError(await editarPromoRuta(req(`promos/${heredado.id}`, "PATCH", { origin: "automatica" }), params(heredado.id)), 422, "fechas_obligatorias");
  });
});
