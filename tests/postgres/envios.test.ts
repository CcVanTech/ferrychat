import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { GET as etiquetas } from "@/app/api/orders/labels/route";
import { GET as listarEnvios, PATCH as cambiarEnvios } from "@/app/api/orders/shipments/route";
import { GET as leerEmpresa, PUT as guardarEmpresa } from "@/app/api/settings/company/route";
import { GET as leerImpresion, PUT as guardarImpresion } from "@/app/api/settings/printing/route";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { confirmOrder, createDraftOrder } from "@/server/orders/service";
import { usarPostgresDePedidos } from "./fixture-pedidos";

/** 092 — Envíos y etiquetas contra Postgres: estado de envío independiente, todo o nada y aislamiento. */

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizationId: string;
let userId: string;
let contactId: string;
let itemId: string;

function sesion(role: string, org = organizationId) {
  vi.mocked(requireSession).mockResolvedValue({ organizationId: org, userId, role });
}
const req = (endpoint: string, method = "GET", body?: object) => new Request(`http://localhost/api/${endpoint}`, {
  method, ...(body && { body: JSON.stringify(body) }), headers: { "Content-Type": "application/json" },
});
async function error(r: Response, status: number, code: string) {
  expect(r.status).toBe(status);
  expect(await r.json()).toMatchObject({ error: { code } });
}
const fila = async (id: string) => (await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, id)))[0]!;

async function crear(org: string, contact: string, item: string, opciones: {
  tipo?: "retiro" | "domicilio"; estado?: "borrador" | "confirmado" | "cancelado"; direccion?: string; fecha?: string; nota?: string;
} = {}) {
  const { tipo = "domicilio", estado = "confirmado", direccion = "Av. 9 de Octubre 123\nGuayaquil", fecha, nota } = opciones;
  const p = await createDraftOrder({
    organizationId: org, contactId: contact, currency: "USD", lines: [{ inventoryItemId: item, quantity: 1 }],
    deliveryType: tipo, ...(tipo === "domicilio" && { deliveryAddress: direccion }), ...(fecha && { deliveryDate: fecha }), ...(nota && { note: nota }),
  });
  if (!p) throw new Error("No se creó el pedido");
  if (estado !== "borrador") {
    expect((await confirmOrder({ organizationId: org, orderId: p.id, actorUserId: userId })).ok).toBe(true);
    if (estado === "cancelado") await db().update(schema.customerOrder).set({ status: "cancelado" }).where(eq(schema.customerOrder.id, p.id));
  }
  return p.id;
}

beforeEach(async () => {
  organizationId = await organizacion();
  userId = await usuario();
  contactId = await contacto(organizationId);
  itemId = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id: itemId, organizationId, sku: itemId, name: "Producto de envío", unit: "pieza", priceMinor: 1000, stock: 50,
  });
  sesion("member");
});

it("fija el día y el estado de envío sin tocar el estado del pedido", async () => {
  const id = await crear(organizationId, contactId, itemId, { fecha: "2026-12-30" });
  const antes = await fila(id);
  expect(antes).toMatchObject({ status: "confirmado", shipDate: null, shipmentState: "pendiente" });

  const r = await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [id], shipDate: "2026-12-22", shipmentState: "en_camino" }));
  expect(r.status).toBe(200);
  expect((await r.json()).orders).toEqual([{ id, shipDate: "2026-12-22", shipmentState: "en_camino", status: "confirmado" }]);
  const despues = await fila(id);
  expect(despues).toMatchObject({ status: "confirmado", shipDate: "2026-12-22", shipmentState: "en_camino", deliveryDate: "2026-12-30" });
  expect(despues.totalMinor).toBe(antes.totalMinor);

  // Solo el estado: el día se queda. Borrar el día vuelve a usar la fecha de entrega.
  expect((await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [id], shipmentState: "pendiente" }))).status).toBe(200);
  expect(await fila(id)).toMatchObject({ shipDate: "2026-12-22", shipmentState: "pendiente" });
  expect((await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [id], shipDate: null }))).status).toBe(200);
  expect(await fila(id)).toMatchObject({ shipDate: null, deliveryDate: "2026-12-30", status: "confirmado" });
  // Idempotente.
  expect((await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [id], shipDate: null }))).status).toBe(200);
  // Cualquier miembro puede (supuesto 092): esta sesión es `member`.
});

it("también admite pedidos en Preparando y no cambia ese estado", async () => {
  const id = await crear(organizationId, contactId, itemId);
  await db().update(schema.customerOrder).set({ status: "preparando" }).where(eq(schema.customerOrder.id, id));
  expect((await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [id], shipmentState: "en_camino" }))).status).toBe(200);
  expect(await fila(id)).toMatchObject({ status: "preparando", shipmentState: "en_camino" });
});

it("rechaza retiro, borrador y cancelado sin cambiar nada", async () => {
  const retiro = await crear(organizationId, contactId, itemId, { tipo: "retiro" });
  const borrador = await crear(organizationId, contactId, itemId, { estado: "borrador" });
  const cancelado = await crear(organizationId, contactId, itemId, { estado: "cancelado" });
  for (const id of [retiro, borrador, cancelado]) {
    const r = await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [id], shipDate: "2026-12-22", shipmentState: "en_camino" }));
    await error(r.clone(), 409, "envio_no_elegible");
    expect((await r.json()).error.details.orderIds).toEqual([id]);
    expect(await fila(id)).toMatchObject({ shipDate: null, shipmentState: "pendiente" });
  }
});

it("el cambio en bloque es atómico: si uno falla, no cambia ninguno", async () => {
  const a = await crear(organizationId, contactId, itemId);
  const b = await crear(organizationId, contactId, itemId);
  const retiro = await crear(organizationId, contactId, itemId, { tipo: "retiro" });
  await error(await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [a, retiro, b], shipmentState: "en_camino", shipDate: "2026-12-22" })), 409, "envio_no_elegible");
  expect(await fila(a)).toMatchObject({ shipDate: null, shipmentState: "pendiente" });
  expect(await fila(b)).toMatchObject({ shipDate: null, shipmentState: "pendiente" });
  await error(await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [a, b, "ord_no_existe"], shipmentState: "en_camino" })), 404, "not_found");
  expect(await fila(a)).toMatchObject({ shipmentState: "pendiente" });
  // Y todos a la vez cuando todo es válido.
  const ok = await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [a, b], shipmentState: "en_camino", shipDate: "2026-12-23" }));
  expect(ok.status).toBe(200);
  expect(await fila(a)).toMatchObject({ shipmentState: "en_camino", shipDate: "2026-12-23" });
  expect(await fila(b)).toMatchObject({ shipmentState: "en_camino", shipDate: "2026-12-23" });
});

it("un pedido de otra organización se trata como inexistente y no cambia", async () => {
  const otra = await organizacion();
  const contactoOtra = await contacto(otra);
  const itemOtra = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({ id: itemOtra, organizationId: otra, sku: itemOtra, name: "Otra", unit: "pieza", priceMinor: 500, stock: 5 });
  const ajeno = await crear(otra, contactoOtra, itemOtra);
  const propio = await crear(organizationId, contactId, itemId);
  await error(await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [propio, ajeno], shipmentState: "en_camino" })), 404, "not_found");
  expect(await fila(ajeno)).toMatchObject({ shipmentState: "pendiente" });
  expect(await fila(propio)).toMatchObject({ shipmentState: "pendiente" });

  const mios = (await (await listarEnvios(req("orders/shipments"))).json()).orders.map((o: { id: string }) => o.id);
  expect(mios).toEqual([propio]);
  sesion("owner", otra);
  expect((await (await listarEnvios(req("orders/shipments"))).json()).orders.map((o: { id: string }) => o.id)).toEqual([ajeno]);
  const prueba = await (await etiquetas(req(`orders/labels?ids=${propio},${ajeno}`))).json();
  expect(prueba.noEncontrados).toEqual([propio]);
  expect(prueba.etiquetas.map((e: { orderId: string }) => e.orderId)).toEqual([ajeno]);
});

it("lista solo domicilio en Confirmado/Preparando, ordenado por día de despacho y sin fecha al final", async () => {
  const sinFecha = await crear(organizationId, contactId, itemId);
  const porEntrega = await crear(organizationId, contactId, itemId, { fecha: "2026-12-24" });
  const porDespacho = await crear(organizationId, contactId, itemId, { fecha: "2026-12-30" });
  await crear(organizationId, contactId, itemId, { tipo: "retiro" });
  await crear(organizationId, contactId, itemId, { estado: "borrador" });
  await crear(organizationId, contactId, itemId, { estado: "cancelado" });
  await cambiarEnvios(req("orders/shipments", "PATCH", { orderIds: [porDespacho], shipDate: "2026-12-21" }));
  const { orders } = await (await listarEnvios(req("orders/shipments"))).json();
  expect(orders.map((o: { id: string }) => o.id)).toEqual([porDespacho, porEntrega, sinFecha]);
  expect(orders[0]).toMatchObject({ contactName: "Cliente de prueba", shipDate: "2026-12-21", cobro: { estado: "pendiente", saldoMinor: 1000 } });
});

it("la etiqueta usa la copia de la dirección, sin notas ni importes, y explica lo que falta", async () => {
  const nota = "INTERNA-QA: revisión financiera; cobrar al entregar USD 23.45.";
  const id = await crear(organizationId, contactId, itemId, { fecha: "2026-12-24", nota });
  expect((await fila(id)).note).toBe(nota);
  await db().update(schema.contact).set({ phone: "593991112222" }).where(eq(schema.contact.id, contactId));
  sesion("owner");
  await guardarEmpresa(req("settings/company", "PUT", { tradeName: "Ferretería QA", address: "Calle 1", senderPhone: "042000000" }));
  const r = await etiquetas(req(`orders/labels?ids=${id}`));
  expect(r.status).toBe(200);
  const cuerpo = await r.json();
  expect(cuerpo.etiquetas[0]).toMatchObject({ ok: true, etiqueta: {
    destinatario: "Cliente de prueba", telefono: "593991112222", direccion: "Av. 9 de Octubre 123\nGuayaquil",
    fechaEntrega: expect.stringMatching(/^24 dic(?:, 2026)?$/),
    remitente: { nombre: "Ferretería QA", direccion: "Calle 1", telefono: "042000000" },
  } });
  expect(cuerpo.etiquetas[0].etiqueta).not.toHaveProperty("nota");
  expect(JSON.stringify(cuerpo)).not.toMatch(/totalMinor|subtotal|saldo|cobrar|amount|currency|tax|INTERNA-QA|USD 23\.45/i);

  // La dirección viva del cliente cambia: la etiqueta sigue con la copia del pedido.
  const dir = newId("contactAddress");
  await db().insert(schema.contactAddress).values({ id: dir, organizationId, contactId, street: "Otra calle 999", isPrimary: true });
  expect((await (await etiquetas(req(`orders/labels?ids=${id}`))).json()).etiquetas[0].etiqueta.direccion).toBe("Av. 9 de Octubre 123\nGuayaquil");

  // Sin teléfono del contacto: se genera igual. Sin dirección o no elegible: no hay etiqueta.
  await db().update(schema.contact).set({ phone: null }).where(eq(schema.contact.id, contactId));
  expect((await (await etiquetas(req(`orders/labels?ids=${id}`))).json()).etiquetas[0]).toMatchObject({ ok: true, etiqueta: { telefono: null } });
  await db().update(schema.customerOrder).set({ deliveryAddress: null }).where(eq(schema.customerOrder.id, id));
  const sin = (await (await etiquetas(req(`orders/labels?ids=${id}`))).json()).etiquetas[0];
  expect(sin).toMatchObject({ ok: false, problemas: [{ codigo: "sin_direccion" }] });
  expect(sin.etiqueta).toBeUndefined();
  const retiro = await crear(organizationId, contactId, itemId, { tipo: "retiro" });
  expect((await (await etiquetas(req(`orders/labels?ids=${retiro}`))).json()).etiquetas[0]).toMatchObject({ ok: false, problemas: [{ codigo: "no_elegible" }] });
  await error(await etiquetas(req("orders/labels")), 422, "invalid_query");
});

it("sin Ajustes › Empresa, el remitente es el nombre de la marca", async () => {
  const id = await crear(organizationId, contactId, itemId);
  const { etiquetas: [e] } = await (await etiquetas(req(`orders/labels?ids=${id}`))).json();
  expect(e.etiqueta.remitente).toEqual({ nombre: expect.any(String), direccion: "", telefono: "" });
  expect(e.etiqueta.remitente.nombre.length).toBeGreaterThan(0);
});

it("Empresa e Impresión: defaults, guardado, filas inválidas, permisos y aislamiento por organización", async () => {
  sesion("owner");
  expect(await (await leerEmpresa()).json()).toEqual({ company: { tradeName: "", address: "", senderPhone: "" } });
  expect(await (await leerImpresion()).json()).toEqual({ printing: { labelFormat: "etiqueta", labelSize: "10x15", labelsPerSheet: 8 } });

  expect((await guardarEmpresa(req("settings/company", "PUT", { tradeName: "Mi negocio", address: "Calle 5", senderPhone: "0999" }))).status).toBe(200);
  expect((await guardarImpresion(req("settings/printing", "PUT", { labelFormat: "hoja", labelSize: "a4", labelsPerSheet: 12 }))).status).toBe(200);
  expect((await (await leerEmpresa()).json()).company.tradeName).toBe("Mi negocio");
  expect((await (await leerImpresion()).json()).printing).toEqual({ labelFormat: "hoja", labelSize: "a4", labelsPerSheet: 12 });

  // Guardar una no pisa las otras columnas de business_setting.
  const [ajustes] = await db().select().from(schema.businessSetting).where(eq(schema.businessSetting.organizationId, organizationId));
  expect(ajustes?.company).toMatchObject({ tradeName: "Mi negocio" });
  expect(ajustes?.payments).toEqual({});

  // Validación y permisos.
  await error(await guardarImpresion(req("settings/printing", "PUT", { labelsPerSheet: 7 })), 422, "invalid_body");
  await error(await guardarEmpresa(req("settings/company", "PUT", { tradeName: "x".repeat(121) })), 422, "invalid_body");
  sesion("member");
  await error(await leerEmpresa(), 403, "forbidden");
  await error(await guardarEmpresa(req("settings/company", "PUT", {})), 403, "forbidden");
  await error(await leerImpresion(), 403, "forbidden");
  await error(await guardarImpresion(req("settings/printing", "PUT", {})), 403, "forbidden");

  // Otra organización: sus propios defaults; no ve ni pisa lo del vecino.
  const otra = await organizacion();
  sesion("owner", otra);
  expect((await (await leerEmpresa()).json()).company.tradeName).toBe("");
  expect((await (await leerImpresion()).json()).printing.labelsPerSheet).toBe(8);
  await guardarEmpresa(req("settings/company", "PUT", { tradeName: "Vecino" }));
  sesion("owner");
  expect((await (await leerEmpresa()).json()).company.tradeName).toBe("Mi negocio");

  // Una fila dañada nunca da 500: vuelve a los valores por defecto.
  await db().update(schema.businessSetting).set({ company: { tradeName: 123 }, printing: { labelsPerSheet: 99, labelFormat: "nada" } })
    .where(eq(schema.businessSetting.organizationId, organizationId));
  const dañada = await leerEmpresa();
  expect(dañada.status).toBe(200);
  expect((await dañada.json()).company).toEqual({ tradeName: "", address: "", senderPhone: "" });
  const imp = await leerImpresion();
  expect(imp.status).toBe(200);
  expect((await imp.json()).printing).toEqual({ labelFormat: "etiqueta", labelSize: "10x15", labelsPerSheet: 8 });
});

it("con PEDIDOS apagado todo responde 404", async () => {
  vi.stubEnv("PEDIDOS", "");
  try {
    for (const r of [await listarEnvios(req("orders/shipments")), await cambiarEnvios(req("orders/shipments", "PATCH", {})), await etiquetas(req("orders/labels?ids=x")),
      await leerEmpresa(), await leerImpresion()]) expect(r.status).toBe(404);
  } finally {
    vi.stubEnv("PEDIDOS", "on");
  }
});

it("128 · el saldo de la etiqueta descuenta abonos vigentes, solo con permiso y de la propia organización", async () => {
  const contraentrega = await crear(organizationId, contactId, itemId);
  const pagado = await crear(organizationId, contactId, itemId);
  const credito = await crear(organizationId, contactId, itemId);
  const legado = await crear(organizationId, contactId, itemId);
  const modalidad = (id: string, collectionMode: "contraentrega" | "credito" | null) =>
    db().update(schema.customerOrder).set({ collectionMode }).where(eq(schema.customerOrder.id, id));
  await modalidad(contraentrega, "contraentrega");
  await modalidad(pagado, "contraentrega");
  await modalidad(credito, "credito");
  await modalidad(legado, null);
  const abono = (orderId: string, amountMinor: number, anulado = false) => db().insert(schema.orderPayment).values({
    id: newId("orderPayment"), organizationId, orderId, amountMinor, method: "efectivo", paidAt: new Date(),
    ...(anulado && { voidedAt: new Date(), voidReason: "error" }),
  });
  await abono(contraentrega, 400);
  await abono(contraentrega, 500, true); // anulado: no cuenta
  await abono(pagado, 1000);

  const ids = [contraentrega, pagado, credito, legado];
  const pedir = async (cobro: boolean, permitidos?: string[], org = organizationId) => {
    vi.mocked(requireSession).mockResolvedValue({
      organizationId: org, userId, role: "member", ...(permitidos && { efectivos: { permitidos } as never }),
    });
    const r = await etiquetas(req(`orders/labels?ids=${ids.join(",")}${cobro ? "&cobro=1" : ""}`));
    return await r.json() as { etiquetas: Array<{ etiqueta: { cobro?: object } }>; noEncontrados: string[] };
  };
  const cobros = (r: Awaited<ReturnType<typeof pedir>>) => r.etiquetas.map((e) => e.etiqueta.cobro);
  const logistica = ["envios.operar"];

  expect(cobros(await pedir(true, [...logistica, "etiquetas.ver_saldo"]))).toEqual([{ saldoMinor: 600, currency: "USD" }, undefined, undefined, undefined]);
  const sinPermiso = await pedir(true, logistica);
  expect(cobros(sinPermiso)).toEqual([{}, undefined, undefined, undefined]);
  expect(JSON.stringify(sinPermiso)).not.toMatch(/saldo|Minor|USD/i);
  expect(cobros(await pedir(false, [...logistica, "etiquetas.ver_saldo"]))).toEqual([undefined, undefined, undefined, undefined]);
  const ajena = await pedir(true, [...logistica, "etiquetas.ver_saldo"], await organizacion());
  expect(ajena.etiquetas).toEqual([]);
});
