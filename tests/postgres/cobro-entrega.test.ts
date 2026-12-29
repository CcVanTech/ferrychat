import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { POST as crearPedidoRoute } from "@/app/api/orders/route";
import { GET as detalle, PATCH as editarPedido } from "@/app/api/orders/[id]/route";
import { PATCH as cambiarEnvios } from "@/app/api/orders/shipments/route";
import { PATCH as responsableCobro } from "@/app/api/orders/[id]/collection-responsible/route";
import { GET as avisosCobro } from "@/app/api/orders/collection-alerts/route";
import { POST as abonar } from "@/app/api/orders/[id]/payments/route";
import { PATCH as fijarSeguimiento } from "@/app/api/orders/[id]/payment-follow-up/route";
import { PATCH as cambiarEstado } from "@/app/api/orders/[id]/status/route";
import { GET as leerModalidad, PUT as guardarModalidad } from "@/app/api/settings/payments/collection-mode/route";
import { PUT as guardarPagos, GET as leerPagos } from "@/app/api/settings/payments/route";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { fechaDeHoy } from "@/lib/pedidos-entrega";
import { confirmOrder, createDraftOrder } from "@/server/orders/service";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizationId: string;
let otroOrganizationId: string;
let ownerUserId: string;
let memberUserId: string;
let ownerMemberId: string;
let memberMemberId: string;
let otroUserId: string;
let otroMemberId: string;
let contactId: string;
let itemId: string;

const sesion = (userId = ownerUserId, role = "owner", org = organizationId) =>
  vi.mocked(requireSession).mockResolvedValue({ organizationId: org, userId, role });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (endpoint: string, method = "GET", body?: object) => new Request(`http://localhost/api/${endpoint}`, {
  method, ...(body !== undefined && { body: JSON.stringify(body) }),
  headers: { "Content-Type": "application/json" },
});
async function error(r: Response, status: number, code: string) {
  expect(r.status).toBe(status);
  expect(await r.json()).toMatchObject({ error: { code } });
}
async function miembro(org: string, userId: string, role = "member") {
  const id = newId("member");
  await db().insert(schema.member).values({ id, organizationId: org, userId, role });
  return id;
}
async function crear(opciones: {
  org?: string; contact?: string; item?: string; modalidad?: "anticipado" | "credito" | "contraentrega";
  tipo?: "retiro" | "domicilio"; confirmar?: boolean;
} = {}) {
  const org = opciones.org ?? organizationId;
  const p = await createDraftOrder({
    organizationId: org, contactId: opciones.contact ?? contactId, currency: "USD",
    lines: [{ inventoryItemId: opciones.item ?? itemId, quantity: 1 }],
    deliveryType: opciones.tipo ?? "domicilio",
    ...(opciones.tipo !== "retiro" && { deliveryAddress: "Av. Prueba 123" }),
    ...(opciones.modalidad && { modalidad: opciones.modalidad }),
  });
  if (!p) throw new Error("No se creó el pedido");
  if (opciones.confirmar !== false) {
    const r = await confirmOrder({ organizationId: org, orderId: p.id, actorUserId: ownerUserId });
    expect(r.ok).toBe(true);
  }
  return p.id;
}
const fila = async (id: string) => (await db().select().from(schema.customerOrder)
  .where(eq(schema.customerOrder.id, id)))[0]!;
const leerDetalle = async (id: string) => (await detalle(req(`orders/${id}`), params(id))).json();
const registrarAbono = (id: string) => abonar(req(`orders/${id}/payments`, "POST", {
  amountMinor: 1000, method: "efectivo",
}), params(id));
const despachar = (orderIds: string[], extra: object = {}) => cambiarEnvios(
  req("orders/shipments", "PATCH", { orderIds, shipmentState: "en_camino", ...extra }));
const fijarResponsable = (id: string, responsableMiembroId: string | null) => responsableCobro(
  req(`orders/${id}/collection-responsible`, "PATCH", { responsableMiembroId }), params(id));

beforeEach(async () => {
  organizationId = await organizacion();
  otroOrganizationId = await organizacion();
  ownerUserId = await usuario();
  memberUserId = await usuario();
  otroUserId = await usuario();
  ownerMemberId = await miembro(organizationId, ownerUserId, "owner");
  memberMemberId = await miembro(organizationId, memberUserId, "member");
  otroMemberId = await miembro(otroOrganizationId, otroUserId, "owner");
  contactId = await contacto(organizationId);
  itemId = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id: itemId, organizationId, sku: itemId, name: "Producto de modalidad", unit: "pieza", priceMinor: 1000, stock: 50,
  });
  void ownerMemberId; void otroMemberId;
  sesion();
});

it("Ajustes › Pagos: canConfigure en servidor, Zod estricto, aislamiento y pagos intactos", async () => {
  expect((await leerModalidad()).status).toBe(200);
  const pagos = (await (await leerPagos()).json()).payments;
  expect((await guardarPagos(req("settings/payments", "PUT", {
    ...pagos, methods: pagos.methods.map((m: { key: string }) => ({ ...m, active: m.key === "efectivo" })),
  }))).status).toBe(200);

  sesion(memberUserId, "member");
  await error(await guardarModalidad(req("settings/payments/collection-mode", "PUT", { modalidadPredeterminada: "anticipado" })), 403, "forbidden");
  await error(await leerModalidad(), 403, "forbidden");
  sesion();
  for (const malo of [
    { modalidadPredeterminada: "pagado" },
    { modalidadPredeterminada: "anticipado", imprimirSaldo: true },
    {},
  ]) await error(await guardarModalidad(req("settings/payments/collection-mode", "PUT", malo)), 422, "invalid_body");

  expect((await guardarModalidad(req("settings/payments/collection-mode", "PUT", { modalidadPredeterminada: "anticipado" }))).status).toBe(200);
  expect(await (await leerModalidad()).json()).toEqual({ modalidadPredeterminada: "anticipado" });
  const [filaAjustes] = await db().select().from(schema.businessSetting)
    .where(eq(schema.businessSetting.organizationId, organizationId));
  const metodos = (filaAjustes?.payments as { methods: Array<{ key: string; active: boolean }> }).methods;
  expect(metodos.find((m) => m.key === "efectivo")?.active).toBe(true);
  expect(metodos.find((m) => m.key === "transferencia")?.active).toBe(false);
  expect(metodos).toHaveLength(4);

  sesion(otroUserId, "owner", otroOrganizationId);
  expect(await (await leerModalidad()).json()).toEqual({ modalidadPredeterminada: null });

  sesion();
  vi.stubEnv("PEDIDOS", "off");
  try {
    expect((await leerModalidad()).status).toBe(404);
    expect((await guardarModalidad(req("settings/payments/collection-mode", "PUT", { modalidadPredeterminada: "credito" }))).status).toBe(404);
  } finally {
    vi.stubEnv("PEDIDOS", "on");
  }
  vi.mocked(requireSession).mockRejectedValueOnce(new UnauthorizedError());
  expect((await leerModalidad()).status).toBe(401);
});

it("crear copia la modalidad del negocio una vez; el PATCH la sustituye solo antes del despacho", async () => {
  const legado = await crear({ confirmar: false });
  expect((await fila(legado)).collectionMode).toBeNull();

  expect((await guardarModalidad(req("settings/payments/collection-mode", "PUT", { modalidadPredeterminada: "credito" }))).status).toBe(200);
  const creadoPorDefecto = await crear({ confirmar: false });
  expect((await fila(creadoPorDefecto)).collectionMode).toBe("credito");
  expect((await fila(legado)).collectionMode).toBeNull();
  const creadoExplicito = await crear({ modalidad: "contraentrega", confirmar: false });
  expect((await fila(creadoExplicito)).collectionMode).toBe("contraentrega");

  await guardarModalidad(req("settings/payments/collection-mode", "PUT", { modalidadPredeterminada: "anticipado" }));
  expect((await fila(creadoPorDefecto)).collectionMode).toBe("credito");
  const porApi = await crearPedidoRoute(req("orders", "POST", {
    contactId, deliveryType: "domicilio", deliveryAddress: "Calle 1", lines: [{ inventoryItemId: itemId, quantity: 1 }],
  }));
  expect(porApi.status).toBe(201);
  expect((await fila((await porApi.json()).order.id)).collectionMode).toBe("anticipado");
  await error(await crearPedidoRoute(req("orders", "POST", {
    contactId, lines: [{ inventoryItemId: itemId, quantity: 1 }], modalidad: "pagado",
  })), 422, "invalid_body");

  expect((await editarPedido(req(`orders/${creadoPorDefecto}`, "PATCH", { modalidad: "anticipado" }), params(creadoPorDefecto))).status).toBe(200);
  expect((await leerDetalle(creadoPorDefecto)).order.collectionMode).toBe("anticipado");
  const cambios = await db().select().from(schema.orderChangeEvent)
    .where(eq(schema.orderChangeEvent.orderId, creadoPorDefecto));
  expect(cambios.some((c) => c.kind === "modalidad")).toBe(true);
  await error(await editarPedido(req(`orders/${creadoPorDefecto}`, "PATCH", { modalidad: "pagado" }), params(creadoPorDefecto)), 422, "invalid_body");

  expect((await editarPedido(req(`orders/${creadoPorDefecto}`, "PATCH", { modalidad: "credito" }), params(creadoPorDefecto))).status).toBe(200);
  expect((await confirmOrder({ organizationId, orderId: creadoPorDefecto, actorUserId: ownerUserId })).ok).toBe(true);
  expect((await despachar([creadoPorDefecto])).status).toBe(200);
  await error(await editarPedido(req(`orders/${creadoPorDefecto}`, "PATCH", { modalidad: "anticipado" }), params(creadoPorDefecto)), 409, "field_locked");
  const entregado = await crear({ confirmar: true });
  await cambiarEstado(req(`orders/${entregado}/status`, "PATCH", { status: "preparando" }), params(entregado));
  await cambiarEstado(req(`orders/${entregado}/status`, "PATCH", { status: "entregado" }), params(entregado));
  await error(await editarPedido(req(`orders/${entregado}`, "PATCH", { modalidad: "credito" }), params(entregado)), 409, "invalid_state");
});

it("despacho: anticipado con saldo bloquea el lote; crédito, contraentrega y legado despachan", async () => {
  const anticipado = await crear({ modalidad: "anticipado" });
  const credito = await crear({ modalidad: "credito" });
  const contraentrega = await crear({ modalidad: "contraentrega" });
  const legado = await crear();
  const retiro = await crear({ modalidad: "anticipado", tipo: "retiro" });
  await db().update(schema.customerOrder).set({ collectionMode: null }).where(eq(schema.customerOrder.id, legado));

  // Programar el día no es despachar: no bloquea.
  expect((await cambiarEnvios(req("orders/shipments", "PATCH", {
    orderIds: [anticipado], shipDate: "2027-01-05",
  }))).status).toBe(200);
  expect(await fila(anticipado)).toMatchObject({ shipDate: "2027-01-05", shipmentState: "pendiente" });

  const bloqueado = await despachar([credito, anticipado]);
  const copiaBloqueado = bloqueado.clone();
  await error(bloqueado, 409, "pago_anticipado_pendiente");
  expect((await copiaBloqueado.json()).error.details.orderIds).toEqual([anticipado]);
  expect(await fila(anticipado)).toMatchObject({ shipmentState: "pendiente" });
  expect(await fila(credito)).toMatchObject({ shipmentState: "pendiente" });

  expect((await registrarAbono(anticipado)).status).toBe(201);
  expect((await despachar([anticipado])).status).toBe(200);
  expect(await fila(anticipado)).toMatchObject({ shipmentState: "en_camino" });
  expect((await despachar([credito, contraentrega, legado])).status).toBe(200);
  expect(await fila(credito)).toMatchObject({ shipmentState: "en_camino" });
  expect(await fila(contraentrega)).toMatchObject({ shipmentState: "en_camino" });
  expect(await fila(legado)).toMatchObject({ shipmentState: "en_camino", collectionMode: null });
  await error(await despachar([retiro]), 409, "envio_no_elegible");
  expect(await fila(retiro)).toMatchObject({ shipmentState: "pendiente" });
  expect(await fila(anticipado)).toMatchObject({ totalMinor: 1000 });
});

it("abono y despacho simultáneos: nunca queda en camino un anticipado con saldo", async () => {
  for (let i = 0; i < 3; i++) {
    const id = await crear({ modalidad: "anticipado" });
    const [despacho, pago] = await Promise.all([despachar([id]), registrarAbono(id)]);
    expect(pago.status).toBe(201);
    const actual = await fila(id);
    const pagos = (await leerDetalle(id)).payments as Array<{ amountMinor: number; voidedAt: string | null }>;
    const activo = pagos.filter((p) => !p.voidedAt).reduce((s, p) => s + p.amountMinor, 0);
    expect(activo).toBe(1000);
    if (despacho.status === 200) {
      expect(actual.shipmentState).toBe("en_camino");
      expect(activo).toBeGreaterThanOrEqual(actual.totalMinor);
    } else {
      expect(despacho.status).toBe(409);
      expect(await despacho.json()).toMatchObject({ error: { code: "pago_anticipado_pendiente" } });
      expect(actual.shipmentState).toBe("pendiente");
    }
  }
});

it("aviso interno de crédito: solo al responsable vigente y desaparece al liquidar o reprogramar", async () => {
  const hoy = fechaDeHoy(new Date());
  const manana = "2099-12-31";
  const id = await crear({ modalidad: "credito" });
  expect((await fijarSeguimiento(req(`orders/${id}/payment-follow-up`, "PATCH", {
    paymentFollowUpDate: fechaDeHoy(new Date(Date.now() - 86_400_000)),
  }), params(id))).status).toBe(200);

  const avisos = async (userId = ownerUserId, role = "owner", org = organizationId) => {
    sesion(userId, role, org);
    return (await avisosCobro()).json() as Promise<{ alerts: Array<{ tipo: string; pedidoId: string }> }>;
  };
  // Sin responsable no se emite a nadie.
  expect((await avisos()).alerts).toEqual([]);
  expect((await avisos(memberUserId, "member")).alerts).toEqual([]);
  sesion();
  expect((await fijarResponsable(id, memberMemberId)).status).toBe(200);
  expect((await avisos(memberUserId, "member")).alerts).toEqual([{ tipo: "cobro_por_revisar", pedidoId: id }]);
  expect((await avisos(memberUserId, "member")).alerts[0]).toEqual({ tipo: "cobro_por_revisar", pedidoId: id });
  // El propietario que no es responsable tampoco lo ve; el miembro de otra organización no.
  expect((await avisos(ownerUserId, "owner")).alerts).toEqual([]);
  expect((await avisos(otroUserId, "owner", otroOrganizationId)).alerts).toEqual([]);

  // Cambiar a un responsable de otra organización se rechaza; quitar el responsable apaga el aviso.
  sesion();
  await error(await fijarResponsable(id, otroMemberId), 422, "miembro_invalido");
  expect((await fijarResponsable(id, null)).status).toBe(200);
  expect((await avisos(memberUserId, "member")).alerts).toEqual([]);
  expect((await fijarResponsable(id, memberMemberId)).status).toBe(200);

  // Reprogamar a futuro, liquidar y cancelar lo apagan; anular el abono no lo revive si está pagado.
  sesion();
  await fijarSeguimiento(req(`orders/${id}/payment-follow-up`, "PATCH", { paymentFollowUpDate: manana }), params(id));
  expect((await avisos(memberUserId, "member")).alerts).toEqual([]);
  await fijarSeguimiento(req(`orders/${id}/payment-follow-up`, "PATCH", { paymentFollowUpDate: hoy }), params(id));
  expect((await avisos(memberUserId, "member")).alerts).toEqual([{ tipo: "cobro_por_revisar", pedidoId: id }]);

  // Crédito con pago completo ya no avisa (aquí se abona por API como owner).
  sesion();
  expect((await registrarAbono(id)).status).toBe(201);
  expect((await avisos(memberUserId, "member")).alerts).toEqual([]);

  // Cambiar modalidad a contraentrega también lo quita, aun con saldo y fecha vencida.
  const otro = await crear({ modalidad: "credito" });
  await fijarResponsable(otro, memberMemberId);
  await fijarSeguimiento(req(`orders/${otro}/payment-follow-up`, "PATCH", { paymentFollowUpDate: hoy }), params(otro));
  expect((await avisos(memberUserId, "member")).alerts).toEqual([{ tipo: "cobro_por_revisar", pedidoId: otro }]);
  await editarPedido(req(`orders/${otro}`, "PATCH", { modalidad: "contraentrega" }), params(otro));
  expect((await avisos(memberUserId, "member")).alerts).toEqual([]);

  // Pedidos de otra organización no aparecen y no se pueden tocar.
  sesion(otroUserId, "owner", otroOrganizationId);
  await error(await fijarResponsable(otro, otroMemberId), 404, "not_found");
  expect((await avisos(otroUserId, "owner", otroOrganizationId)).alerts).toEqual([]);
});

it("aislamiento entre organizaciones en modalidad, despacho y avisos", async () => {
  const contactoOtro = await contacto(otroOrganizationId);
  const itemOtro = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id: itemOtro, organizationId: otroOrganizationId, sku: itemOtro, name: "Producto ajeno", unit: "pieza", priceMinor: 1000, stock: 5,
  });
  const ajeno = await crear({
    org: otroOrganizationId, contact: contactoOtro, item: itemOtro, modalidad: "anticipado", tipo: "retiro",
  });
  // Forzar domicilio en el ajeno para probar la guarda de despacho entre negocios.
  await db().update(schema.customerOrder).set({ deliveryType: "domicilio", deliveryAddress: "Otra 1" })
    .where(eq(schema.customerOrder.id, ajeno));
  const propio = await crear({ modalidad: "credito" });
  sesion();
  await error(await despachar([propio, ajeno]), 404, "not_found");
  expect(await fila(ajeno)).toMatchObject({ shipmentState: "pendiente" });
  expect(await fila(propio)).toMatchObject({ shipmentState: "pendiente" });
  await error(await editarPedido(req(`orders/${ajeno}`, "PATCH", { modalidad: "credito" }), params(ajeno)), 404, "not_found");
  await error(await fijarResponsable(ajeno, memberMemberId), 404, "not_found");
  sesion(otroUserId, "owner", otroOrganizationId);
  expect(await (await leerModalidad()).json()).toEqual({ modalidadPredeterminada: null });
});
