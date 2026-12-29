import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { POST as abonar } from "@/app/api/orders/[id]/payments/route";
import { POST as anular } from "@/app/api/orders/[id]/payments/[paymentId]/void/route";
import { PATCH as cambiar } from "@/app/api/orders/[id]/status/route";
import { GET as saldos } from "@/app/api/orders/pending-balances/route";
import { GET as listar } from "@/app/api/orders/route";
import { GET as detalle } from "@/app/api/orders/[id]/route";
import { GET as pagos, PUT as ajustar } from "@/app/api/settings/payments/route";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { folioPedido } from "@/lib/eventos-hilo";
import { eventosDeConversacion } from "@/server/inbox/eventos";
import { confirmOrder, createDraftOrder } from "@/server/orders/service";
import { leerCursorDeSaldos, saldosPendientes } from "@/server/orders/pagos";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizationId: string;
let userId: string;
let contactId: string;
let conversationId: string;
let itemId: string;

function sesion(role: string, org = organizationId) {
  vi.mocked(requireSession).mockResolvedValue({ organizationId: org, userId, role });
}

beforeEach(async () => {
  organizationId = await organizacion();
  userId = await usuario();
  contactId = await contacto(organizationId);
  conversationId = newId("conversation");
  itemId = newId("inventoryItem");
  await db().insert(schema.conversation).values({ id: conversationId, organizationId, contactId });
  await db().insert(schema.inventoryItem).values({
    id: itemId, organizationId, sku: itemId, name: "Producto de cobro", unit: "pieza", priceMinor: 1000, stock: 10,
  });
  sesion("owner");
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (endpoint: string, method = "GET", body?: object, clave?: string) => new Request(`http://localhost/api/${endpoint}`, {
  method, ...(body && { body: JSON.stringify(body) }),
  headers: { "Content-Type": "application/json", ...(clave && { "Idempotency-Key": clave }) },
});

async function pedido(confirmado = true) {
  const p = await createDraftOrder({
    organizationId, contactId, conversationId, currency: "USD", lines: [{ inventoryItemId: itemId, quantity: 1 }],
  });
  if (!p) throw new Error("No se creó el pedido");
  if (confirmado) expect((await confirmOrder({ organizationId, orderId: p.id, actorUserId: userId })).ok).toBe(true);
  return p.id;
}
const registrar = (id: string, monto: number, clave?: string, extra?: object) => abonar(
  req(`orders/${id}/payments`, "POST", { amountMinor: monto, method: "efectivo", reference: "ref privada", ...extra }, clave), params(id));
const estado = (id: string, status: string) => cambiar(req(`orders/${id}/status`, "PATCH", { status }), params(id));
const anularPago = (id: string, paymentId: string, reason = "Error de caja") => anular(
  req(`orders/${id}/payments/${paymentId}/void`, "POST", { reason }), { params: Promise.resolve({ id, paymentId }) });
const leer = async (id: string) => (await detalle(req(`orders/${id}`), params(id))).json();
async function error(r: Response, status: number, code: string) {
  expect(r.status).toBe(status);
  expect(await r.json()).toMatchObject({ error: { code } });
}

it("serializa dos abonos que juntos superarían el saldo y deja un solo evento", async () => {
  const id = await pedido();
  const r = await Promise.all([registrar(id, 600), registrar(id, 600)]);
  expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
  await error(r.find((x) => !x.ok)!, 409, "supera_saldo");
  const resultado = await leer(id);
  expect(resultado.payments).toHaveLength(1);
  expect(resultado.order.cobro).toEqual({ estado: "abonado", pagadoMinor: 600, saldoMinor: 400 });
  const eventos = await eventosDeConversacion(organizationId, conversationId);
  expect(eventos?.filter((e) => e.texto.startsWith("Abono registrado")).map((e) => e.texto))
    .toEqual([`Abono registrado en el pedido ${folioPedido(id)}`]);
});

it("repite una clave simultánea por cabecera/cuerpo, incluso si ya no queda saldo", async () => {
  const id = await pedido();
  const r = await Promise.all([registrar(id, 1000, "misma"), registrar(id, 1000, undefined, { idempotencyKey: "misma" })]);
  expect(r.map((x) => x.status).sort()).toEqual([200, 201]);
  const [a, b] = await Promise.all(r.map((x) => x.json()));
  expect(a.payment.id).toBe(b.payment.id);
  const resultado = await leer(id);
  expect(resultado.payments).toHaveLength(1);
  expect(resultado.order.cobro).toEqual({ estado: "pagado", pagadoMinor: 1000, saldoMinor: 0 });
  await error(await registrar(id, 100, "header", { idempotencyKey: "body" }), 422, "clave_invalida");
});

it("rechaza importes inválidos, métodos inactivos y borradores sin escribir nada", async () => {
  const id = await pedido(false);
  await error(await registrar(id, 100), 409, "estado_sin_cobro");
  await confirmOrder({ organizationId, orderId: id, actorUserId: userId });
  for (const monto of [0, -1, 1.01, Number.MAX_SAFE_INTEGER + 1]) {
    await error(await registrar(id, monto), 422, "invalid_body");
  }
  const settings = (await (await pagos()).json()).payments;
  expect(settings.methods.map((m: { key: string }) => m.key)).toEqual(["efectivo", "transferencia", "tarjeta", "otro"]);
  await db().insert(schema.businessSetting).values({ organizationId, company: { tradeName: "No tocar" }, printing: { labelSize: "a6" } });
  expect((await ajustar(req("settings/payments", "PUT", {
    ...settings, methods: settings.methods.map((m: { key: string }) => ({ ...m, active: m.key !== "efectivo" })),
  }))).status).toBe(200);
  const [fila] = await db().select().from(schema.businessSetting).where(eq(schema.businessSetting.organizationId, organizationId));
  expect(fila).toMatchObject({ company: { tradeName: "No tocar" }, printing: { labelSize: "a6" } });
  for (const method of ["efectivo", "no_existe"]) await error(await registrar(id, 100, undefined, { method }), 422, "metodo_inactivo");
  expect((await leer(id)).payments).toEqual([]);
  expect((await leer(id)).order.cobro).toEqual({ estado: "pendiente", pagadoMinor: 0, saldoMinor: 1000 });
});

it("aplica PROV-01/02 y anula una sola vez incluso después de cancelar", async () => {
  const id = await pedido();
  const { payment } = await (await registrar(id, 300)).json();
  await error(await estado(id, "borrador"), 409, "abonos_activos");
  const cancelado = await estado(id, "cancelado");
  expect(cancelado.status).toBe(200);
  expect(await cancelado.json()).toMatchObject({ abonadoAlCancelarMinor: 300, detalle: { order: { status: "cancelado" } } });
  await error(await registrar(id, 100), 409, "estado_sin_cobro");
  await error(await estado(id, "borrador"), 409, "abonos_activos");
  sesion("member");
  expect((await leer(id)).puedeAnular).toBe(false);
  await error(await anularPago(id, payment.id), 403, "forbidden");
  await error(await pagos(), 403, "forbidden");
  await error(await ajustar(req("settings/payments", "PUT", {})), 403, "forbidden");
  sesion("admin");
  expect((await leer(id)).puedeAnular).toBe(true);
  await error(await anularPago(id, payment.id, "  "), 422, "invalid_body");
  const r = await Promise.all([anularPago(id, payment.id), anularPago(id, payment.id)]);
  expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
  await error(r.find((x) => !x.ok)!, 409, "abono_anulado");
  const resultado = await leer(id);
  expect(resultado.payments).toMatchObject([{ id: payment.id, voidReason: "Error de caja", voidedAt: expect.any(String) }]);
  expect(resultado.order.cobro).toEqual({ estado: "pendiente", pagadoMinor: 0, saldoMinor: 1000 });
  expect((await estado(id, "borrador")).status).toBe(200);
  const eventos = await eventosDeConversacion(organizationId, conversationId);
  expect(eventos?.filter((e) => e.texto.startsWith("Abono anulado"))).toHaveLength(1);
  expect(JSON.stringify(eventos)).not.toContain("Error de caja");
});

it("filtra saldos y aísla listado, ajustes y operaciones por organización", async () => {
  const id = await pedido();
  const sinConfirmar = await pedido(false);
  const liquidado = await pedido();
  expect((await registrar(liquidado, 1000)).status).toBe(201);
  const { payment } = await (await registrar(id, 250)).json();
  const lista = await listar(req("orders?conSaldo=true"));
  expect(lista.status).toBe(200);
  expect((await lista.json()).orders.map((p: {id: string}) => p.id)).toEqual([id]);
  expect(await (await saldos(req(`orders/pending-balances?contactId=${contactId}`))).json()).toMatchObject({
    count: 1, orders: [{ id, contactId, contactName: "Cliente de prueba", saldoMinor: 750 }],
  });
  expect(await (await saldos(req("orders/pending-balances?countOnly=1"))).json()).toEqual({ count: 1, orders: [] });
  sesion("owner", await organizacion());
  await error(await registrar(id, 250), 404, "not_found");
  await error(await anularPago(id, payment.id), 404, "not_found");
  await error(await detalle(req(`orders/${id}`), params(id)), 404, "not_found");
  expect((await (await listar(req("orders?conSaldo=1"))).json()).orders).toEqual([]);
  expect(await (await saldos(req(`orders/pending-balances?contactId=${contactId}`))).json()).toEqual({ count: 0, orders: [], hasMore: false });
  sesion("owner");
  expect((await leer(id)).order.cobro.saldoMinor).toBe(750);
  expect((await leer(sinConfirmar)).payments).toEqual([]);
});

it("rechaza reutilizar una clave con otro importe, método o referencia y no cambia nada", async () => {
  const id = await pedido();
  const primero = await registrar(id, 400, "clave-fija", { reference: "  R-1 " });
  expect(primero.status).toBe(201);
  const { payment } = await primero.json();
  const repetido = await registrar(id, 400, "clave-fija", { reference: "R-1" });
  expect(repetido.status).toBe(200);
  expect((await repetido.json()).payment.id).toBe(payment.id);
  await error(await registrar(id, 500, "clave-fija", { reference: "R-1" }), 409, "clave_reutilizada");
  await error(await registrar(id, 400, "clave-fija", { reference: "R-1", method: "tarjeta" }), 409, "clave_reutilizada");
  await error(await registrar(id, 400, "clave-fija", { reference: "otra" }), 409, "clave_reutilizada");
  await error(await registrar(id, 400, "clave-fija", { reference: undefined }), 409, "clave_reutilizada");
  const resultado = await leer(id);
  expect(resultado.payments).toHaveLength(1);
  expect(resultado.payments[0]).toMatchObject({ id: payment.id, amountMinor: 400, method: "efectivo", reference: "R-1" });
  expect(resultado.order.cobro).toEqual({ estado: "abonado", pagadoMinor: 400, saldoMinor: 600 });
});

it("con la misma clave y otro importe en paralelo gana uno y el otro recibe 409", async () => {
  const id = await pedido();
  const r = await Promise.all([registrar(id, 300, "carrera"), registrar(id, 700, "carrera")]);
  expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
  await error(r.find((x) => !x.ok)!, 409, "clave_reutilizada");
  expect((await leer(id)).payments).toHaveLength(1);
});

it("valida la fecha del abono: ni futura ni anterior a la creación del pedido", async () => {
  const id = await pedido();
  const dia = 86_400_000;
  await error(await registrar(id, 100, undefined, { paidAt: new Date(Date.now() + dia).toISOString() }), 422, "invalid_body");
  await error(await registrar(id, 100, undefined, { paidAt: "2099-01-01T00:00:00Z" }), 422, "invalid_body");
  await error(await registrar(id, 100, undefined, { paidAt: new Date(Date.now() - 365 * dia).toISOString() }), 422, "fecha_invalida");
  expect((await registrar(id, 100, undefined, { paidAt: new Date(Date.now() + 60_000).toISOString() })).status).toBe(201);
  expect((await registrar(id, 100, undefined, { paidAt: new Date().toISOString() })).status).toBe(201);
  expect((await leer(id)).payments).toHaveLength(2);
});

it("lista de saldos con tope y una fila de ajustes inválida no rompe el detalle", async () => {
  const id = await pedido();
  await db().insert(schema.businessSetting).values({
    organizationId, payments: { methods: [{ key: "x", label: "A", active: true }, { key: "x", label: "B", active: true }] },
  });
  const r = await detalle(req(`orders/${id}`), params(id));
  expect(r.status).toBe(200);
  expect((await r.json()).paymentMethods.map((m: { key: string }) => m.key)).toEqual(["efectivo", "transferencia", "tarjeta", "otro"]);
  const todos = await (await saldos(req("orders/pending-balances"))).json();
  expect(todos).toMatchObject({ count: 1, hasMore: false });
});

it("serializa volver a borrador contra registrar un abono", async () => {
  const id = await pedido();
  const [pago, volver] = await Promise.all([registrar(id, 200), estado(id, "borrador")]);
  const resultado = await leer(id);
  if (pago.status === 201) {
    await error(volver, 409, "abonos_activos");
    expect(resultado.order.status).toBe("confirmado");
    expect(resultado.payments).toHaveLength(1);
  } else {
    await error(pago, 409, "estado_sin_cobro");
    expect(volver.status).toBe(200);
    expect(resultado.order.status).toBe("borrador");
    expect(resultado.payments).toHaveLength(0);
  }
});

it("refleja el importe real que existía al cancelar si corren en paralelo", async () => {
  const id = await pedido();
  const [abono, cancelar] = await Promise.all([registrar(id, 200), estado(id, "cancelado")]);
  expect(cancelar.status).toBe(200);
  const resultado = await cancelar.json();
  expect(resultado.detalle.order.status).toBe("cancelado");
  if (abono.status === 201) {
    expect(resultado.abonadoAlCancelarMinor).toBe(200);
    expect(resultado.detalle.payments).toHaveLength(1);
  } else {
    await error(abono, 409, "estado_sin_cobro");
    expect(resultado.abonadoAlCancelarMinor).toBe(0);
    expect(resultado.detalle.payments).toEqual([]);
  }
});

it("oculta todas las rutas nuevas con PEDIDOS apagado", async () => {
  const id = await pedido();
  vi.stubEnv("PEDIDOS", "off");
  try {
    expect((await registrar(id, 200)).status).toBe(404);
    expect((await anularPago(id, "pay_no_existe")).status).toBe(404);
    expect((await saldos(req("orders/pending-balances"))).status).toBe(404);
    expect((await pagos()).status).toBe(404);
    expect((await ajustar(req("settings/payments", "PUT", {}))).status).toBe(404);
  } finally {
    vi.stubEnv("PEDIDOS", "on");
  }
  expect((await leer(id)).payments).toEqual([]);
});

it("pagina los saldos de un contacto con cursor: llega a todos, sin repetir ni omitir", async () => {
  const ids = [await pedido(), await pedido(), await pedido(), await pedido(), await pedido()];
  const vistos: string[] = [];
  let cursor: string | undefined;
  let paginas = 0;
  do {
    const pagina = await saldosPendientes(organizationId, contactId, false,
      { tope: 2, cursor: cursor ? leerCursorDeSaldos(cursor)! : undefined }) as {
        orders: { id: string }[]; hasMore: boolean; nextCursor?: string };
    vistos.push(...pagina.orders.map((o) => o.id));
    cursor = pagina.nextCursor;
    expect(pagina.hasMore).toBe(cursor !== undefined);
    paginas++;
  } while (cursor && paginas < 10);
  expect(paginas).toBe(3);
  expect([...vistos].sort()).toEqual([...ids].sort());
  expect(new Set(vistos).size).toBe(5);
});

it("la ruta de saldos acepta el cursor y rechaza uno inválido", async () => {
  await pedido();
  expect((await saldos(req(`orders/pending-balances?contactId=${contactId}&cursor=basura`))).status).toBe(422);
  const r = await saldos(req(`orders/pending-balances?contactId=${contactId}`));
  expect(await r.json()).toMatchObject({ hasMore: false });
});

it("la ruta de saldos rechaza con 422 un cursor con fecha u hora imposible", async () => {
  await pedido();
  const cursor = (createdAt: string) => Buffer.from(JSON.stringify({ createdAt, id: "ord_x" })).toString("base64url");
  for (const imposible of ["2026-02-30T10:00:00.000000Z", "2026-13-01T10:00:00.000000Z", "2026-01-01T24:00:00.000Z", "2026-04-31T10:00:00.123456Z"]) {
    expect((await saldos(req(`orders/pending-balances?contactId=${contactId}&cursor=${cursor(imposible)}`))).status, imposible).toBe(422);
  }
  expect(leerCursorDeSaldos(cursor("2026-02-28T10:00:00.123456Z"))).toEqual({ createdAt: "2026-02-28T10:00:00.123456Z", id: "ord_x" });
});
