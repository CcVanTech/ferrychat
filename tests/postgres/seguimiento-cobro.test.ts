import { beforeEach, expect, it, vi } from "vitest";
import { PATCH as seguimiento } from "@/app/api/orders/[id]/payment-follow-up/route";
import { POST as abonar } from "@/app/api/orders/[id]/payments/route";
import { POST as anular } from "@/app/api/orders/[id]/payments/[paymentId]/void/route";
import { PATCH as cambiar } from "@/app/api/orders/[id]/status/route";
import { GET as listar } from "@/app/api/orders/route";
import { GET as detalle, PATCH as editarPedido } from "@/app/api/orders/[id]/route";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { confirmOrder, createDraftOrder } from "@/server/orders/service";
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
    id: itemId, organizationId, sku: itemId, name: "Producto de seguimiento", unit: "pieza", priceMinor: 1000, stock: 10,
  });
  sesion("owner");
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (endpoint: string, method = "GET", body?: object) => new Request(`http://localhost/api/${endpoint}`, {
  method, ...(body !== undefined && { body: JSON.stringify(body) }),
  headers: { "Content-Type": "application/json" },
});

async function pedido(confirmado = true) {
  const p = await createDraftOrder({
    organizationId, contactId, conversationId, currency: "USD", lines: [{ inventoryItemId: itemId, quantity: 1 }],
  });
  if (!p) throw new Error("No se creó el pedido");
  if (confirmado) expect((await confirmOrder({ organizationId, orderId: p.id, actorUserId: userId })).ok).toBe(true);
  return p.id;
}

const fijar = (id: string, paymentFollowUpDate: string | null) =>
  seguimiento(req(`orders/${id}/payment-follow-up`, "PATCH", { paymentFollowUpDate }), params(id));
const registrar = (id: string, monto: number) => abonar(
  req(`orders/${id}/payments`, "POST", { amountMinor: monto, method: "efectivo" }), params(id));
const anularPago = (id: string, paymentId: string) => anular(
  req(`orders/${id}/payments/${paymentId}/void`, "POST", { reason: "Error de caja" }), { params: Promise.resolve({ id, paymentId }) });
const estado = (id: string, status: string) => cambiar(req(`orders/${id}/status`, "PATCH", { status }), params(id));
const leer = async (id: string) => (await detalle(req(`orders/${id}`), params(id))).json();

async function error(r: Response, status: number, code: string) {
  expect(r.status).toBe(status);
  expect(await r.json()).toMatchObject({ error: { code } });
}

it("fija, cambia y quita la fecha en elegibles (pasada/hoy/futura) y la expone en detalle y listado", async () => {
  const id = await pedido();
  expect((await registrar(id, 200)).status).toBe(201); // un abono parcial sigue dejando saldo

  const hoy = new Date().toISOString().slice(0, 10);
  for (const fecha of ["2020-01-01", hoy, "2099-12-31"]) {
    const r = await fijar(id, fecha);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      orderId: id, changed: true, paymentFollowUpDate: fecha,
      detalle: { order: { id, paymentFollowUpDate: fecha, cobro: { saldoMinor: 800 } } },
    });
  }
  const repetida = await fijar(id, "2099-12-31");
  expect(repetida.status).toBe(200);
  expect(await repetida.json()).toMatchObject({ changed: false, paymentFollowUpDate: "2099-12-31" });

  expect((await leer(id)).order.paymentFollowUpDate).toBe("2099-12-31");
  const lista = await listar(req("orders?conSaldo=true"));
  expect(lista.status).toBe(200);
  expect((await lista.json()).orders).toEqual([
    expect.objectContaining({ id, paymentFollowUpDate: "2099-12-31", cobro: { saldoMinor: 800, pagadoMinor: 200, estado: "abonado" } }),
  ]);

  const quitada = await fijar(id, null);
  expect(quitada.status).toBe(200);
  expect(await quitada.json()).toMatchObject({ changed: true, paymentFollowUpDate: null, detalle: { order: { paymentFollowUpDate: null } } });
  expect(await (await fijar(id, null)).json()).toMatchObject({ changed: false, paymentFollowUpDate: null });
  expect((await leer(id)).order.paymentFollowUpDate).toBeNull();
});

it("rechaza estados inelegibles, conserva la fecha al pagar/cancelar y la devuelve al anular el abono", async () => {
  const borrador = await pedido(false);
  await error(await fijar(borrador, "2026-12-21"), 409, "no_elegible");
  await error(await fijar(borrador, null), 409, "no_elegible");

  const id = await pedido();
  expect((await fijar(id, "2026-12-21")).status).toBe(200);
  const { payment } = await (await registrar(id, 1000)).json();
  // Pagado: se conserva la fecha guardada, pero ya no se muestra ni se puede tocar.
  let actual = await leer(id);
  expect(actual.order.cobro).toEqual({ estado: "pagado", pagadoMinor: 1000, saldoMinor: 0 });
  expect(actual.order.paymentFollowUpDate).toBe("2026-12-21");
  await error(await fijar(id, "2026-12-22"), 409, "no_elegible");
  await error(await fijar(id, null), 409, "no_elegible");
  expect((await (await listar(req("orders?conSaldo=true"))).json()).orders.map((o: { id: string }) => o.id)).toEqual([]);

  // Al anular el abono vuelve el saldo y la fecha conservada sigue ahí para quitarla a mano.
  expect((await anularPago(id, payment.id)).status).toBe(200);
  actual = await leer(id);
  expect(actual.order.cobro).toEqual({ estado: "pendiente", pagadoMinor: 0, saldoMinor: 1000 });
  expect(actual.order.paymentFollowUpDate).toBe("2026-12-21");
  expect((await (await listar(req("orders?conSaldo=true"))).json()).orders).toEqual([
    expect.objectContaining({ id, paymentFollowUpDate: "2026-12-21" }),
  ]);
  expect(await (await fijar(id, null)).json()).toMatchObject({ changed: true, paymentFollowUpDate: null });

  const cancelable = await pedido();
  expect((await fijar(cancelable, "2026-12-20")).status).toBe(200);
  expect((await estado(cancelable, "cancelado")).status).toBe(200);
  const cancelado = await leer(cancelable);
  expect(cancelado.order.status).toBe("cancelado");
  expect(cancelado.order.paymentFollowUpDate).toBe("2026-12-20");
  await error(await fijar(cancelable, "2026-12-22"), 409, "no_elegible");
  await error(await fijar(cancelable, null), 409, "no_elegible");
  expect((await (await listar(req("orders?conSaldo=true"))).json()).orders.map((o: { id: string }) => o.id)).toEqual([id]);
  // Reabrir a borrador sigue siendo inelegible; al confirmar de nuevo con saldo, la fecha conservada vuelve.
  expect((await estado(cancelable, "borrador")).status).toBe(200);
  await error(await fijar(cancelable, null), 409, "no_elegible");
  expect((await confirmOrder({ organizationId, orderId: cancelable, actorUserId: userId })).ok).toBe(true);
  expect((await leer(cancelable)).order.paymentFollowUpDate).toBe("2026-12-20");
  expect((await fijar(cancelable, null)).status).toBe(200);
});

it("permisos existentes, aislamiento, bandera PEDIDOS y validación Zod", async () => {
  const id = await pedido();
  sesion("member");
  expect((await fijar(id, "2026-12-21")).status).toBe(200);
  expect((await leer(id)).order.paymentFollowUpDate).toBe("2026-12-21");

  sesion("owner", await organizacion());
  await error(await fijar(id, "2026-12-22"), 404, "not_found");
  await error(await fijar(id, null), 404, "not_found");
  sesion("owner");
  expect((await leer(id)).order.paymentFollowUpDate).toBe("2026-12-21");

  for (const malo of [
    { paymentFollowUpDate: "2026-02-30" },
    { paymentFollowUpDate: "2026-2-1" },
    { paymentFollowUpDate: "" },
    {},
    { paymentFollowUpDate: "2026-12-21", extra: 1 },
  ]) {
    const r = await seguimiento(req(`orders/${id}/payment-follow-up`, "PATCH", malo), params(id));
    await error(r, 422, "invalid_body");
  }
  expect((await seguimientoPathLargo(id)).status).toBe(422);
  // El PATCH general del pedido es estricto: no es una segunda puerta para la fecha.
  await error(await editarPedido(
    req(`orders/${id}`, "PATCH", { paymentFollowUpDate: "2026-12-22" }), params(id)
  ), 422, "invalid_body");
  expect((await leer(id)).order.paymentFollowUpDate).toBe("2026-12-21");

  vi.stubEnv("PEDIDOS", "off");
  try {
    expect((await fijar(id, null)).status).toBe(404);
  } finally {
    vi.stubEnv("PEDIDOS", "on");
  }
  vi.mocked(requireSession).mockRejectedValueOnce(new UnauthorizedError());
  expect((await fijar(id, null)).status).toBe(401);
  expect((await leer(id)).order.paymentFollowUpDate).toBe("2026-12-21");
});

async function seguimientoPathLargo(id: string) {
  const largo = `${id}${"x".repeat(101)}`;
  return seguimiento(req(`orders/${largo}/payment-follow-up`, "PATCH", { paymentFollowUpDate: null }), params(largo));
}

it("serializa el seguimiento con un abono que liquida el pedido: o se fija antes o responde 409", async () => {
  const id = await pedido();
  const [pago, fecha] = await Promise.all([registrar(id, 1000), fijar(id, "2026-12-21")]);
  expect(pago.status).toBe(201);
  expect([200, 409]).toContain(fecha.status);
  const actual = await leer(id);
  expect(actual.order.cobro).toEqual({ estado: "pagado", pagadoMinor: 1000, saldoMinor: 0 });
  if (fecha.status === 200) {
    expect(await fecha.json()).toMatchObject({ paymentFollowUpDate: "2026-12-21", changed: true });
    expect(actual.order.paymentFollowUpDate).toBe("2026-12-21");
    await error(await fijar(id, null), 409, "no_elegible");
  } else {
    await error(fecha, 409, "no_elegible");
    expect(actual.order.paymentFollowUpDate).toBeNull();
  }
});

it("133 — nota interna: se edita sin mover la fecha, tope de 200 y quitar la fecha la borra", async () => {
  const id = await pedido();
  const guardar = (body: object) => seguimiento(req(`orders/${id}/payment-follow-up`, "PATCH", body), params(id));
  const nota = async () => (await leer(id)).order.paymentFollowUpNote;
  const fecha = "2030-01-15";

  await error(await guardar({ paymentFollowUpDate: null, note: "sin fecha" }), 422, "invalid_body");
  await error(await guardar({ paymentFollowUpDate: fecha, note: "x".repeat(201) }), 422, "invalid_body");
  expect(await (await guardar({ paymentFollowUpDate: fecha, note: "  Paga el viernes  " })).json())
    .toMatchObject({ changed: true, paymentFollowUpNote: "Paga el viernes" });
  // Ausente la conserva: un cliente anterior no la borra.
  expect(await (await fijar(id, "2030-02-01")).json()).toMatchObject({ paymentFollowUpNote: "Paga el viernes" });
  expect(await (await guardar({ paymentFollowUpDate: "2030-02-01", note: "x".repeat(200) })).json()).toMatchObject({ changed: true });
  expect(await nota()).toHaveLength(200);
  expect((await (await listar(req("orders"))).json()).orders[0].paymentFollowUpNote).toHaveLength(200);
  expect(await (await fijar(id, null)).json()).toMatchObject({ paymentFollowUpNote: null });
  expect(await (await fijar(id, fecha)).json()).toMatchObject({ paymentFollowUpNote: null });

  sesion("owner", await organizacion());
  await error(await guardar({ paymentFollowUpDate: fecha, note: "ajena" }), 404, "not_found");
});
