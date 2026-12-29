import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as detalleRuta } from "@/app/api/orders/[id]/route";
import { GET as listar } from "@/app/api/orders/route";
import { POST as registrarPago } from "@/app/api/orders/[id]/payments/route";
import { POST as anularPagoRuta } from "@/app/api/orders/[id]/payments/[paymentId]/void/route";
import { PATCH as cambiarEstado } from "@/app/api/orders/[id]/status/route";
import { POST as registrarDevolucion } from "@/app/api/orders/[id]/refunds/route";
import { POST as anularDevolucion } from "@/app/api/orders/[id]/refunds/[refundId]/void/route";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { eventosDeConversacion } from "@/server/inbox/eventos";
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
    id: itemId, organizationId, sku: itemId, name: "Producto de devolución", unit: "pieza",
    priceMinor: 10000, taxRateBps: 0, stock: 5, minimumStock: 0,
  });
  sesion("owner");
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const paramsDevolucion = (id: string, refundId: string) => ({ params: Promise.resolve({ id, refundId }) });
const req = (endpoint: string, method = "GET", body?: object, clave?: string) =>
  new Request(`http://localhost/api/${endpoint}`, {
    method,
    ...(body !== undefined && { body: JSON.stringify(body) }),
    headers: { "Content-Type": "application/json", ...(clave ? { "Idempotency-Key": clave } : {}) },
  });

async function json<T = Record<string, unknown>>(r: Response): Promise<T> {
  return await r.json() as T;
}

async function error(r: Response, status: number, code: string) {
  expect(r.status).toBe(status);
  const texto = await r.text();
  if (!texto.trim()) {
    expect(code).toBe("pedidos_disabled");
    return;
  }
  expect(JSON.parse(texto)).toMatchObject({ error: { code } });
}

async function leer(id: string) {
  const r = await detalleRuta(req(`orders/${id}`), params(id));
  expect(r.status).toBe(200);
  return await json<{
    order: {
      id: string; status: string; totalMinor: number; currency: string;
      cobro: { estado: string; pagadoMinor: number; saldoMinor: number };
      devolucion: { estado: string; abonadoMinor: number; devueltoMinor: number; porDevolverMinor: number };
    };
    payments: Array<{ id: string; amountMinor: number; voidedAt: string | null }>;
    refunds?: Array<{ id: string; amountMinor: number; reason: string; reference: string | null; actorName: string | null; voidedAt: string | null; voidReason: string | null; voidedByName: string | null }>;
    puedeRegistrarDevolucion: boolean;
    puedeAnularDevolucion: boolean;
    lines: unknown[];
  }>(r);
}

async function pedidoCanceladoConPagos(montos: number[]) {
  const p = await createDraftOrder({
    organizationId, contactId, conversationId, currency: "USD", lines: [{ inventoryItemId: itemId, quantity: 1 }],
  });
  if (!p) throw new Error("No se creó el pedido");
  expect((await confirmOrder({ organizationId, orderId: p.id, actorUserId: userId })).ok).toBe(true);
  const paymentIds: string[] = [];
  for (const monto of montos) {
    const pago = await registrarPago(
      req(`orders/${p.id}/payments`, "POST", { amountMinor: monto, method: "efectivo", reference: "abono" }),
      params(p.id),
    );
    expect(pago.status).toBe(201);
    const { payment } = await json<{ payment: { id: string } }>(pago);
    paymentIds.push(payment.id);
  }
  const cancelado = await cambiarEstado(req(`orders/${p.id}/status`, "PATCH", { status: "cancelado" }), params(p.id));
  expect(cancelado.status).toBe(200);
  return { id: p.id, paymentIds };
}

async function pedidoCancelado(montoAbono = 5000) {
  const { id, paymentIds } = await pedidoCanceladoConPagos([montoAbono]);
  return { id, paymentId: paymentIds[0]! };
}

const registrar = (id: string, body: object, clave?: string) =>
  registrarDevolucion(req(`orders/${id}/refunds`, "POST", body, clave), params(id));
const anular = (id: string, refundId: string, body: object, clave?: string) =>
  anularDevolucion(req(`orders/${id}/refunds/${refundId}/void`, "POST", body, clave), paramsDevolucion(id, refundId));
const anularPago = (id: string, paymentId: string, reason = "Error de caja") =>
  anularPagoRuta(req(`orders/${id}/payments/${paymentId}/void`, "POST", { reason }), { params: Promise.resolve({ id, paymentId }) });

async function auditorias(action: "devolucion.registrar" | "devolucion.anular") {
  return await db().select().from(schema.authorizationAudit).where(and(
    eq(schema.authorizationAudit.organizationId, organizationId),
    eq(schema.authorizationAudit.action, action),
  ));
}

async function eventosDevolucion() {
  const eventos = await eventosDeConversacion(organizationId, conversationId);
  return (eventos ?? []).filter((e) => e.texto.startsWith("Devolución"));
}

async function estadoFisico(id: string, item = itemId) {
  const [orden] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, id));
  const [itemFila] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, item));
  const movimientos = await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, id));
  const pagos = await db().select().from(schema.orderPayment).where(eq(schema.orderPayment.orderId, id));
  return {
    estado: orden?.status, totalMinor: orden?.totalMinor,
    stock: itemFila?.stock, movimientos: movimientos.length,
    pagos: pagos.map((p) => ({ id: p.id, amountMinor: p.amountMinor, voidedAt: p.voidedAt })),
  };
}

describe("109 — devoluciones manuales en Postgres 16 con migraciones", () => {
  it("regresión 50−20=30, guarda del tope, exceso 31 rechazado y stock/abonos intactos", async () => {
    const { id, paymentId } = await pedidoCancelado();
    const antes = await estadoFisico(id);
    expect(antes).toMatchObject({ estado: "cancelado", totalMinor: 10000, stock: 5, movimientos: 2 });
    expect(antes.pagos).toEqual([{ id: paymentId, amountMinor: 5000, voidedAt: null }]);
    const detalleAntes = await leer(id);
    expect(detalleAntes.order.devolucion).toEqual({
      estado: "devolucion_pendiente", abonadoMinor: 5000, devueltoMinor: 0, porDevolverMinor: 5000,
    });
    expect(detalleAntes.refunds).toEqual([]);

    const primera = await registrar(id, {
      amountMinor: 2000, method: "efectivo", reason: "Producto dañado", reference: "NC-1",
    }, "ref-20");
    expect(primera.status).toBe(201);
    const cuerpo = await json<{ refund: { id: string; amountMinor: number; reason: string; reference: string | null; actorName: string | null; voidedAt: string | null }; detalle: { order: { devolucion: unknown }; refunds: unknown[] } }>(primera);
    expect(cuerpo.refund).toMatchObject({
      amountMinor: 2000, reason: "Producto dañado", reference: "NC-1", actorName: "Operador de prueba", voidedAt: null,
    });
    expect(cuerpo.detalle.order.devolucion).toEqual({
      estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 2000, porDevolverMinor: 3000,
    });
    expect(cuerpo.detalle.refunds).toHaveLength(1);

    const tras20 = await estadoFisico(id);
    expect(tras20).toEqual(antes);
    const detalle20 = await leer(id);
    expect(detalle20.order.devolucion).toEqual({
      estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 2000, porDevolverMinor: 3000,
    });
    expect(detalle20.payments).toEqual([expect.objectContaining({ id: paymentId, amountMinor: 5000, voidedAt: null })]);
    expect(detalle20.order.cobro).toEqual({ estado: "abonado", pagadoMinor: 5000, saldoMinor: 5000 });
    expect(detalle20.order.totalMinor).toBe(10000);

    const eventos = await eventosDevolucion();
    expect(eventos.map((e) => e.texto)).toEqual([expect.stringContaining("Devolución registrada en el pedido")]);
    expect(JSON.stringify(eventos)).not.toContain("Producto dañado");
    expect(JSON.stringify(eventos)).not.toContain("NC-1");
    expect(JSON.stringify(eventos)).not.toContain("2000");

    const auditoria = await auditorias("devolucion.registrar");
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      organizationId, actorType: "sesion", actorId: userId, action: "devolucion.registrar",
      result: "permitido", targetType: "pedido", targetId: id, before: null, after: null,
    });
    expect(JSON.stringify(auditoria[0])).not.toContain("Producto dañado");
    expect(JSON.stringify(auditoria[0])).not.toContain("NC-1");
    expect(JSON.stringify(auditoria[0])).not.toContain("2000");

    await error(await registrar(id, { amountMinor: 3100, method: "efectivo", reason: "Exceso" }), 409, "supera_por_devolver");
    expect((await leer(id)).order.devolucion.porDevolverMinor).toBe(3000);
    expect(await estadoFisico(id)).toEqual(antes);
    expect(await auditorias("devolucion.registrar")).toHaveLength(1);
    expect(await eventosDevolucion()).toHaveLength(1);

    const resto = await registrar(id, { amountMinor: 3000, method: "transferencia", reason: "Liquidación" }, "ref-30");
    expect(resto.status).toBe(201);
    const detalleFinal = await leer(id);
    expect(detalleFinal.order.devolucion).toEqual({
      estado: "devuelto", abonadoMinor: 5000, devueltoMinor: 5000, porDevolverMinor: 0,
    });
    expect(detalleFinal.refunds).toHaveLength(2);
    expect(detalleFinal.order.cobro).toEqual({ estado: "abonado", pagadoMinor: 5000, saldoMinor: 5000 });
    await error(await registrar(id, { amountMinor: 1, method: "efectivo", reason: "Sobra" }), 409, "devuelto");
    expect(await estadoFisico(id)).toEqual(antes);

    const lista = await listar(req("orders?pagina=1&limit=25"));
    expect(lista.status).toBe(200);
    const cuerpoLista = await json<{ orders: Array<{ id: string; devolucion: unknown; refunds?: unknown[] }> }>(lista);
    const fila = cuerpoLista.orders.find((o) => o.id === id);
    expect(fila?.devolucion).toEqual({
      estado: "devuelto", abonadoMinor: 5000, devueltoMinor: 5000, porDevolverMinor: 0,
    });
    expect(fila?.refunds).toHaveLength(2);
    const listaLegado = await listar(req("orders?limit=200"));
    const cuerpoLegado = await json<{ orders: Array<{ id: string; devolucion?: unknown }> }>(listaLegado);
    expect(cuerpoLegado.orders.find((o) => o.id === id)?.devolucion).toEqual(fila?.devolucion);
  });

  it("idempotencia de alta: repetición, datos distintos, simultaneidad y repetición tras anular", async () => {
    const { id } = await pedidoCancelado();
    const body = { amountMinor: 2000, method: "efectivo", reason: "Producto dañado", reference: " R-1 " };
    const primero = await registrar(id, body, "k1");
    expect(primero.status).toBe(201);
    const original = (await json<{ refund: { id: string } }>(primero)).refund;

    const repetido = await registrar(id, { ...body, reference: "R-1" }, "k1");
    expect(repetido.status).toBe(200);
    expect((await json<{ refund: { id: string } }>(repetido)).refund.id).toBe(original.id);
    expect((await leer(id)).refunds).toHaveLength(1);
    expect(await eventosDevolucion()).toHaveLength(1);
    expect(await auditorias("devolucion.registrar")).toHaveLength(1);

    for (const cambio of [
      { amountMinor: 2001 }, { method: "tarjeta" }, { reason: "Otro" }, { reference: "R-2" },
    ]) {
      await error(await registrar(id, { ...body, ...cambio }, "k1"), 409, "clave_reutilizada");
    }
    const discrepante = await registrarDevolucion(
      req(`orders/${id}/refunds`, "POST", { ...body, idempotencyKey: "k2" }, "k1"), params(id),
    );
    await error(discrepante, 422, "clave_invalida");
    expect((await leer(id)).refunds).toHaveLength(1);

    const simultaneos = await Promise.all([
      registrar(id, { amountMinor: 1000, method: "efectivo", reason: "Misma clave" }, "k-same"),
      registrar(id, { amountMinor: 1000, method: "efectivo", reason: "Misma clave" }, "k-same"),
    ]);
    expect(simultaneos.map((r) => r.status).sort()).toEqual([200, 201]);
    const idsSimultaneos = await Promise.all(simultaneos.map(async (r) => (await json<{ refund: { id: string } }>(r)).refund.id));
    expect(new Set(idsSimultaneos).size).toBe(1);
    expect((await leer(id)).refunds).toHaveLength(2);

    const anulada = await anular(id, original.id, { reason: "Error de captura" }, "v-1");
    expect(anulada.status).toBe(200);
    const repetidaTrasAnular = await registrar(id, body, "k1");
    expect(repetidaTrasAnular.status).toBe(200);
    const trasAnular = await json<{ refund: { id: string; voidedAt: string | null } }>(repetidaTrasAnular);
    expect(trasAnular.refund.id).toBe(original.id);
    expect(trasAnular.refund.voidedAt).not.toBeNull();
    expect((await leer(id)).refunds).toHaveLength(2);
    expect(await auditorias("devolucion.registrar")).toHaveLength(2);
  });

  it("concurrencia: dos altas de 20 con 30 restantes dejan una sola y la perdedora recibe 409", async () => {
    const { id } = await pedidoCancelado();
    expect((await registrar(id, { amountMinor: 2000, method: "efectivo", reason: "Previa" }, "previa")).status).toBe(201);
    const [a, b] = await Promise.all([
      registrar(id, { amountMinor: 2000, method: "efectivo", reason: "Carrera A" }, "carrera-a"),
      registrar(id, { amountMinor: 2000, method: "efectivo", reason: "Carrera B" }, "carrera-b"),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    await error(a.status === 409 ? a : b, 409, "supera_por_devolver");
    const detalle = await leer(id);
    expect(detalle.order.devolucion).toEqual({
      estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 4000, porDevolverMinor: 1000,
    });
    expect(detalle.refunds).toHaveLength(2);
    expect(await eventosDevolucion()).toHaveLength(2);
    expect(await auditorias("devolucion.registrar")).toHaveLength(2);
  });

  it("anulación auditada: conserva fila, recalcula, idempotencia y rechazos de clave/estado", async () => {
    const { id } = await pedidoCancelado();
    const r1 = (await json<{ refund: { id: string } }>(await registrar(id, { amountMinor: 2000, method: "efectivo", reason: "Uno" }, "k1"))).refund;
    const r2 = (await json<{ refund: { id: string } }>(await registrar(id, { amountMinor: 1000, method: "efectivo", reason: "Dos" }, "k2"))).refund;

    const anulada = await anular(id, r1.id, { reason: " Error de captura " }, "v1");
    expect(anulada.status).toBe(200);
    const cuerpo = await json<{ refund: { id: string; voidedAt: string | null; voidReason: string | null; voidedByName: string | null }; detalle: { order: { devolucion: unknown }; refunds: unknown[] }; created: boolean }>(anulada);
    expect(cuerpo.created).toBe(true);
    expect(cuerpo.refund).toMatchObject({ id: r1.id, voidReason: "Error de captura", voidedByName: "Operador de prueba" });
    expect(cuerpo.refund.voidedAt).toEqual(expect.any(String));
    expect(cuerpo.detalle.order.devolucion).toEqual({
      estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 1000, porDevolverMinor: 4000,
    });
    expect(cuerpo.detalle.refunds).toHaveLength(2);
    expect(await eventosDevolucion()).toHaveLength(3);
    expect(await auditorias("devolucion.anular")).toHaveLength(1);
    expect(JSON.stringify(await auditorias("devolucion.anular"))).not.toContain("Error de captura");

    const repetida = await anular(id, r1.id, { reason: "Error de captura" }, "v1");
    expect(repetida.status).toBe(200);
    expect((await json<{ created: boolean }>(repetida)).created).toBe(false);
    expect(await eventosDevolucion()).toHaveLength(3);
    expect(await auditorias("devolucion.anular")).toHaveLength(1);

    await error(await anular(id, r1.id, { reason: "Otro motivo" }, "v1"), 409, "clave_reutilizada");
    await error(await anular(id, r1.id, { reason: "Error de captura" }), 409, "devolucion_anulada");
    await error(await anular(id, r2.id, { reason: "Otra" }, "v1"), 409, "clave_reutilizada");
    expect((await leer(id)).refunds?.find((d) => d.id === r2.id)?.voidedAt).toBeNull();

    expect((await anular(id, r2.id, { reason: "Segunda anulación" }, "v2")).status).toBe(200);
    const detalle = await leer(id);
    expect(detalle.order.devolucion).toEqual({
      estado: "devolucion_pendiente", abonadoMinor: 5000, devueltoMinor: 0, porDevolverMinor: 5000,
    });
    expect(detalle.refunds).toHaveLength(2);
    expect(await eventosDevolucion()).toHaveLength(4);
    expect(await auditorias("devolucion.anular")).toHaveLength(2);

    expect((await registrar(id, { amountMinor: 2000, method: "efectivo", reason: "Nueva" }, "k3")).status).toBe(201);
    expect((await leer(id)).order.devolucion).toEqual({
      estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 2000, porDevolverMinor: 3000,
    });
  });

  it("guarda anularAbono: rechaza si deja activos por debajo de lo devuelto y libera al anular devolución", async () => {
    const { id, paymentId } = await pedidoCancelado(5000);
    const refund = (await json<{ refund: { id: string } }>(
      await registrar(id, { amountMinor: 2000, method: "efectivo", reason: "Devolución" }, "k1"),
    )).refund;

    await error(await anularPago(id, paymentId), 409, "devolucion_activa");
    expect((await leer(id)).payments[0]).toMatchObject({ id: paymentId, voidedAt: null });
    expect(await eventosDevolucion()).toHaveLength(1);

    expect((await anular(id, refund.id, { reason: "Corrección" }, "v1")).status).toBe(200);
    expect((await anularPago(id, paymentId)).status).toBe(200);
    expect((await leer(id)).order.cobro).toEqual({ estado: "pendiente", pagadoMinor: 0, saldoMinor: 10000 });

    // Dos abonos 30+20, devolución de 20: anular 20 deja 30 ≥ 20; luego el segundo ya no cabe.
    const doble = await pedidoCanceladoConPagos([3000, 2000]);
    const segundoPagoId = doble.paymentIds[1]!;
    const refundDoble = (await json<{ refund: { id: string } }>(
      await registrar(doble.id, { amountMinor: 2000, method: "efectivo", reason: "Parcial" }, "kd"),
    )).refund;
    expect((await anularPago(doble.id, segundoPagoId)).status).toBe(200);
    await error(await anularPago(doble.id, doble.paymentIds[0]!), 409, "devolucion_activa");
    expect((await leer(doble.id)).payments.filter((p) => p.voidedAt === null)).toHaveLength(1);
    expect((await anular(doble.id, refundDoble.id, { reason: "Corrección" }, "vd")).status).toBe(200);
    expect((await anularPago(doble.id, doble.paymentIds[0]!)).status).toBe(200);
  });

  it("permisos, aislamiento por organización, bandera PEDIDOS y DTO sin notas/referencias/actores a no autorizados", async () => {
    const { id } = await pedidoCancelado();
    const refund = (await json<{ refund: { id: string } }>(
      await registrar(id, { amountMinor: 2000, method: "efectivo", reason: "Motivo secreto", reference: "REF-SECRETA" }, "k1"),
    )).refund;

    sesion("admin");
    const detalleAdmin = await leer(id);
    expect(detalleAdmin.puedeRegistrarDevolucion).toBe(true);
    expect(detalleAdmin.puedeAnularDevolucion).toBe(true);
    expect(detalleAdmin.refunds?.[0]).toMatchObject({
      reason: "Motivo secreto", reference: "REF-SECRETA", actorName: "Operador de prueba",
    });
    const comoAdmin = await registrar(id, { amountMinor: 1000, method: "efectivo", reason: "Admin" }, "k-admin");
    expect(comoAdmin.status).toBe(201);

    sesion("member");
    const detalleMember = await leer(id);
    expect(detalleMember.puedeRegistrarDevolucion).toBe(false);
    expect(detalleMember.puedeAnularDevolucion).toBe(false);
    expect(detalleMember.order.devolucion).toEqual({
      estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 3000, porDevolverMinor: 2000,
    });
    expect(detalleMember.refunds).toBeUndefined();
    const textoMember = JSON.stringify(detalleMember);
    expect(textoMember).not.toContain("Motivo secreto");
    expect(textoMember).not.toContain("REF-SECRETA");
    expect(textoMember).not.toContain("Operador de prueba");
    await error(await registrar(id, { amountMinor: 500, method: "efectivo", reason: "No autorizado" }), 403, "forbidden");
    await error(await anular(id, refund.id, { reason: "No autorizado" }), 403, "forbidden");

    const listaMember = await listar(req("orders?pagina=1&limit=25"));
    expect(listaMember.status).toBe(200);
    const ordenesMember = (await json<{ orders: Array<{ id: string; devolucion: unknown; refunds?: unknown[] }> }>(listaMember)).orders;
    const filaMember = ordenesMember.find((o) => o.id === id);
    expect(filaMember?.devolucion).toEqual({
      estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 3000, porDevolverMinor: 2000,
    });
    expect(filaMember?.refunds).toBeUndefined();
    expect(JSON.stringify(filaMember)).not.toContain("Motivo secreto");
    expect(JSON.stringify(filaMember)).not.toContain("REF-SECRETA");

    sesion("owner", await organizacion());
    await error(await detalleRuta(req(`orders/${id}`), params(id)), 404, "not_found");
    await error(await registrar(id, { amountMinor: 500, method: "efectivo", reason: "Ajeno" }), 404, "not_found");
    await error(await anular(id, refund.id, { reason: "Ajeno" }), 404, "not_found");

    sesion("owner");
    vi.stubEnv("PEDIDOS", "off");
    try {
      await error(await detalleRuta(req(`orders/${id}`), params(id)), 404, "pedidos_disabled");
      await error(await registrar(id, { amountMinor: 500, method: "efectivo", reason: "Apagado" }), 404, "pedidos_disabled");
      await error(await anular(id, refund.id, { reason: "Apagado" }), 404, "pedidos_disabled");
    } finally {
      vi.stubEnv("PEDIDOS", "on");
    }

    vi.mocked(requireSession).mockRejectedValueOnce(new UnauthorizedError());
    const sinSesion = await registrarDevolucion(
      req(`orders/${id}/refunds`, "POST", { amountMinor: 500, method: "efectivo", reason: "Sin sesión" }),
      params(id),
    );
    expect(sinSesion.status).toBe(401);
    expect((await leer(id)).refunds).toHaveLength(2);
  });
});
