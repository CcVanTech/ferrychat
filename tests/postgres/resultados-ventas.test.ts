import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/lib/db";
import { newId, newOrderId } from "@/lib/db/ids";
import { resolvePeriod } from "@/server/analytics/period";
import { pedidosBlock, sumarSerie } from "@/server/analytics/pedidos";
import { saldosPendientes } from "@/server/orders/pagos";
import { cancelOrder, confirmOrder, createDraftOrder, pasarABorrador } from "@/server/orders/service";
import { requireSession } from "@/lib/auth/session";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let org1: string;
let org2: string;
let contactId: string;
let contact2: string;
let userId: string;

beforeEach(async () => {
  org1 = await organizacion();
  org2 = await organizacion();
  userId = await usuario();
  contactId = await contacto(org1);
  contact2 = await contacto(org2);
});

const TZ = "America/Mexico_City";
const periodo = (from: string, to: string) => resolvePeriod({ from, to, timezone: TZ, now: new Date("2026-12-23T12:00:00Z") });

async function pedido(input: {
  organizationId?: string;
  contact?: string;
  status?: "borrador" | "confirmado" | "preparando" | "entregado" | "cancelado";
  totalMinor?: number;
  currency?: string;
  confirmedAt?: string | null;
  cancellationAt?: string | null;
  event?: boolean;
}) {
  const id = newOrderId();
  const org = input.organizationId ?? org1;
  await db().insert(schema.customerOrder).values({
    id,
    organizationId: org,
    contactId: input.contact ?? contactId,
    status: input.status ?? "borrador",
    currency: input.currency ?? "MXN",
    totalMinor: input.totalMinor ?? 0,
    subtotalMinor: input.totalMinor ?? 0,
    confirmedAt: input.confirmedAt ? new Date(input.confirmedAt) : null,
  });
  if (input.event) {
    await db().insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"),
      organizationId: org,
      orderId: id,
      fromStatus: "borrador",
      toStatus: "confirmado",
      occurredAt: new Date(input.confirmedAt ?? "2026-11-01T12:00:00Z"),
    });
  }
  if (input.cancellationAt) {
    await db().insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"),
      organizationId: org,
      orderId: id,
      fromStatus: "confirmado",
      toStatus: "cancelado",
      occurredAt: new Date(input.cancellationAt),
    });
  }
  return id;
}

async function abono(orderId: string, amountMinor: number, paidAt: string, org = org1, voidedAt?: string) {
  await db().insert(schema.orderPayment).values({
    id: newId("orderPayment"),
    organizationId: org,
    orderId,
    amountMinor,
    method: "efectivo",
    paidAt: new Date(paidAt),
    voidedAt: voidedAt ? new Date(voidedAt) : null,
  });
}

async function devolucion(orderId: string, amountMinor: number, paidAt: string, org = org1, voidedAt?: string) {
  await db().insert(schema.orderRefund).values({
    id: newId("orderRefund"),
    organizationId: org,
    orderId,
    amountMinor,
    method: "efectivo",
    reason: "Prueba",
    paidAt: new Date(paidAt),
    voidedAt: voidedAt ? new Date(voidedAt) : null,
  });
}

const mxn = (bloque: Awaited<ReturnType<typeof pedidosBlock>>) =>
  bloque.monedas.find((m) => m.currency === "MXN")!;

describe("#14 · Resultados — dinero desde Pedidos contra Postgres", () => {
  it("confirmado en noviembre y cancelado en diciembre: cada uno en su fecha y sin mover el mes pasado", async () => {
    await pedido({
      status: "cancelado",
      totalMinor: 10_000,
      confirmedAt: "2026-11-15T12:00:00Z",
      cancellationAt: "2026-12-05T12:00:00Z",
      event: true,
    });

    const noviembre = await pedidosBlock(org1, periodo("2026-11-01", "2026-11-30"), "MXN");
    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");

    expect(mxn(noviembre)).toMatchObject({
      vendidoMinor: 10_000,
      confirmadoMinor: 10_000,
      canceladoMinor: 0,
      cobradoMinor: 0,
    });
    expect(mxn(diciembre)).toMatchObject({
      vendidoMinor: -10_000,
      confirmadoMinor: 0,
      canceladoMinor: 10_000,
      canceladoAntesMinor: 10_000,
      cobradoMinor: 0,
    });
  });

  it("cancelado en diciembre, reabierto a borrador en enero y cancelado desde borrador en febrero: la cancelación sigue en diciembre", async () => {
    const id = await pedido({
      status: "cancelado",
      totalMinor: 10_000,
      confirmedAt: "2026-11-15T18:00:00Z",
    });
    const eventos: Array<[string | null, string, string]> = [
      ["borrador", "confirmado", "2026-11-15T18:00:00Z"],
      ["confirmado", "cancelado", "2026-12-05T18:00:00Z"],
      ["cancelado", "borrador", "2027-01-10T18:00:00Z"],
      ["borrador", "cancelado", "2027-02-05T18:00:00Z"],
    ];
    for (const [from, to, at] of eventos) {
      await db().insert(schema.orderStatusEvent).values({
        id: newId("orderStatusEvent"),
        organizationId: org1,
        orderId: id,
        fromStatus: from as "borrador" | "confirmado" | "cancelado",
        toStatus: to as "borrador" | "confirmado" | "cancelado",
        occurredAt: new Date(at),
      });
    }

    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    const enero = await pedidosBlock(org1, periodo("2027-01-01", "2027-01-31"), "MXN");
    const febrero = await pedidosBlock(org1, periodo("2027-02-01", "2027-02-28"), "MXN");

    expect(mxn(diciembre)).toMatchObject({
      confirmadoMinor: 0,
      canceladoMinor: 10_000,
      vendidoMinor: -10_000,
      canceladoAntesMinor: 10_000,
    });
    expect(mxn(enero)).toMatchObject({ confirmadoMinor: 0, canceladoMinor: 0, vendidoMinor: 0 });
    expect(mxn(febrero)).toMatchObject({ confirmadoMinor: 0, canceladoMinor: 0, vendidoMinor: 0 });
    expect(febrero.canceladosSinEvento).toBe(0);
  });

  it("pagado y devuelto en meses distintos: cada movimiento por su fecha y las devoluciones bajan Cobrado, no Vendido", async () => {
    const id = await pedido({
      status: "cancelado",
      totalMinor: 10_000,
      confirmedAt: "2026-11-10T12:00:00Z",
      cancellationAt: "2026-12-02T12:00:00Z",
      event: true,
    });
    await abono(id, 5_000, "2026-11-20T12:00:00Z");
    await devolucion(id, 2_000, "2026-12-05T12:00:00Z");

    const noviembre = await pedidosBlock(org1, periodo("2026-11-01", "2026-11-30"), "MXN");
    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");

    expect(mxn(noviembre)).toMatchObject({ cobradoMinor: 5_000, recibidoMinor: 5_000, devueltoMinor: 0 });
    expect(mxn(diciembre)).toMatchObject({
      vendidoMinor: -10_000,
      cobradoMinor: -2_000,
      recibidoMinor: 0,
      devueltoMinor: 2_000,
    });
    // Por devolver hoy es el AHORA: no depende del periodo elegido.
    expect(mxn(noviembre).porDevolverMinor).toBe(3_000);
    expect(mxn(diciembre).porDevolverMinor).toBe(3_000);
  });

  it("pagado sin devolver: Cobrado del periodo del abono y todo pendiente por devolver hoy", async () => {
    const id = await pedido({
      status: "cancelado",
      totalMinor: 10_000,
      confirmedAt: "2026-11-10T12:00:00Z",
      cancellationAt: "2026-12-02T12:00:00Z",
      event: true,
    });
    await abono(id, 4_000, "2026-11-20T12:00:00Z");

    const noviembre = await pedidosBlock(org1, periodo("2026-11-01", "2026-11-30"), "MXN");
    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");

    expect(mxn(noviembre).cobradoMinor).toBe(4_000);
    expect(mxn(diciembre).cobradoMinor).toBe(0);
    expect(mxn(diciembre).porDevolverMinor).toBe(4_000);
  });

  it("varios abonos y devoluciones en el mismo pedido no duplican filas; los anulados no cuentan", async () => {
    const id = await pedido({
      status: "cancelado",
      totalMinor: 10_000,
      confirmedAt: "2026-12-03T12:00:00Z",
      cancellationAt: "2026-12-10T12:00:00Z",
      event: true,
    });
    await abono(id, 2_000, "2026-12-04T12:00:00Z");
    await abono(id, 3_000, "2026-12-05T12:00:00Z");
    await abono(id, 1_000, "2026-12-05T12:00:00Z", org1, "2026-12-06T12:00:00Z");
    await devolucion(id, 500, "2026-12-11T12:00:00Z");
    await devolucion(id, 300, "2026-12-12T12:00:00Z");
    await devolucion(id, 200, "2026-12-12T12:00:00Z", org1, "2026-12-13T12:00:00Z");

    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    expect(mxn(diciembre)).toMatchObject({
      confirmadoMinor: 10_000,
      canceladoMinor: 10_000,
      vendidoMinor: 0,
      recibidoMinor: 5_000,
      devueltoMinor: 800,
      cobradoMinor: 4_200,
      porDevolverMinor: 4_200,
    });
  });

  it("un borrador cancelado no cuenta en ningún lado", async () => {
    await pedido({ status: "cancelado", totalMinor: 5_000, confirmedAt: null, cancellationAt: "2026-12-05T12:00:00Z" });
    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    expect(mxn(diciembre)).toMatchObject({ confirmadoMinor: 0, canceladoMinor: 0, vendidoMinor: 0 });
    expect(diciembre.canceladosSinEvento).toBe(0);
  });

  it("reabierto y reconfirmado cuenta una sola vez en su última confirmación; un borrador nunca es venta aunque conserve confirmedAt", async () => {
    const itemId = newId("inventoryItem");
    await db().insert(schema.inventoryItem).values({
      id: itemId, organizationId: org1, sku: itemId, name: "Artículo", unit: "pieza",
      priceMinor: 1_000, taxRateBps: 0, stock: 10, minimumStock: 0,
    });
    const draft = await createDraftOrder({
      organizationId: org1,
      contactId,
      currency: "MXN",
      lines: [{ inventoryItemId: itemId, quantity: 2 }],
    });
    expect(draft).not.toBeNull();
    const id = draft!.id;
    expect((await confirmOrder({ organizationId: org1, orderId: id, actorUserId: userId })).ok).toBe(true);
    expect((await cancelOrder({ organizationId: org1, orderId: id, actorUserId: userId })).ok).toBe(true);
    expect((await pasarABorrador({ organizationId: org1, orderId: id, actorUserId: userId, desde: "cancelado" })).ok).toBe(true);

    // El borrador reabierto conserva confirmedAt y total, pero no es venta.
    const [enBorrador] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, id));
    expect(enBorrador?.confirmedAt).not.toBeNull();
    expect(enBorrador?.totalMinor).toBeGreaterThan(0);
    const borrador = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    expect(mxn(borrador)).toMatchObject({ confirmadoMinor: 0, canceladoMinor: 0, vendidoMinor: 0 });

    expect((await confirmOrder({ organizationId: org1, orderId: id, actorUserId: userId })).ok).toBe(true);
    const reconfirmado = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    expect(mxn(reconfirmado).confirmadoMinor).toBe(enBorrador!.totalMinor);
    expect(mxn(reconfirmado).canceladoMinor).toBe(0);
    expect(mxn(reconfirmado).vendidoMinor).toBe(enBorrador!.totalMinor);
  });

  it("cancelado sin evento: no cuenta como venta ni como cancelación, se informa aparte y no se inventa fecha", async () => {
    await pedido({ status: "cancelado", totalMinor: 7_000, confirmedAt: "2026-11-10T12:00:00Z", cancellationAt: null });
    await pedido({ status: "confirmado", totalMinor: 2_000, confirmedAt: "2026-12-03T12:00:00Z" });

    const noviembre = await pedidosBlock(org1, periodo("2026-11-01", "2026-11-30"), "MXN");
    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    expect(mxn(noviembre).confirmadoMinor).toBe(0);
    expect(mxn(diciembre).confirmadoMinor).toBe(2_000);
    expect(mxn(diciembre).canceladoMinor).toBe(0);
    expect(noviembre.canceladosSinEvento).toBe(1);
    expect(diciembre.canceladosSinEvento).toBe(1);
  });

  it("la serie diaria de Vendido y Cobrado suma exactamente la tarjeta, con día negativo y solo la moneda del negocio", async () => {
    await pedido({ status: "confirmado", totalMinor: 10_000, confirmedAt: "2026-12-01T18:00:00Z" });
    const cancelado = await pedido({
      status: "cancelado",
      totalMinor: 4_000,
      confirmedAt: "2026-11-20T18:00:00Z",
      cancellationAt: "2026-12-03T18:00:00Z",
      event: true,
    });
    await abono(cancelado, 5_000, "2026-12-02T18:00:00Z");
    await devolucion(cancelado, 2_000, "2026-12-03T18:00:00Z");
    await pedido({ status: "confirmado", totalMinor: 99_000, currency: "USD", confirmedAt: "2026-12-04T18:00:00Z" });

    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    const m = mxn(diciembre);
    expect(diciembre.series).toHaveLength(31);
    expect(sumarSerie(diciembre.series, "vendidoMinor")).toBe(m.vendidoMinor);
    expect(sumarSerie(diciembre.series, "cobradoMinor")).toBe(m.cobradoMinor);
    expect(diciembre.series.find((d) => d.bucket === "2026-12-03")).toMatchObject({
      vendidoMinor: -4_000,
      cobradoMinor: -2_000,
    });
    // La moneda ajena no entra a la serie de la moneda del negocio.
    expect(sumarSerie(diciembre.series, "vendidoMinor")).toBe(6_000);
    expect(sumarSerie(diciembre.series, "cobradoMinor")).toBe(3_000);
  });

  it("separa monedas y organizaciones", async () => {
    await pedido({ status: "confirmado", totalMinor: 10_000, currency: "MXN", confirmedAt: "2026-12-05T12:00:00Z" });
    await pedido({ status: "confirmado", totalMinor: 5_000, currency: "USD", confirmedAt: "2026-12-06T12:00:00Z" });
    await pedido({ organizationId: org2, contact: contact2, status: "confirmado", totalMinor: 99_000, confirmedAt: "2026-12-07T12:00:00Z" });

    const bloque = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    expect(bloque.monedas.map((m) => m.currency)).toEqual(["MXN", "USD"]);
    expect(bloque.monedas.find((m) => m.currency === "MXN")?.confirmadoMinor).toBe(10_000);
    expect(bloque.monedas.find((m) => m.currency === "USD")?.confirmadoMinor).toBe(5_000);
    expect(bloque.monedas.reduce((a, m) => a + m.confirmadoMinor, 0)).toBe(15_000);
  });

  it("respeta los límites de fecha en la zona horaria del negocio", async () => {
    // America/Mexico_City: diciembre empieza 2026-12-01T06:00Z y termina 2027-01-01T06:00Z.
    await pedido({ status: "confirmado", totalMinor: 1_000, confirmedAt: "2026-12-01T05:59:59Z" });
    await pedido({ status: "confirmado", totalMinor: 2_000, confirmedAt: "2026-12-01T06:00:00Z" });
    await pedido({ status: "confirmado", totalMinor: 4_000, confirmedAt: "2027-01-01T05:59:59Z" });
    await pedido({ status: "confirmado", totalMinor: 8_000, confirmedAt: "2027-01-01T06:00:00Z" });

    const diciembre = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    expect(mxn(diciembre).confirmadoMinor).toBe(6_000);
  });

  it("Por cobrar hoy coincide con el saldo de Pedidos", async () => {
    const a = await pedido({ status: "confirmado", totalMinor: 10_000, confirmedAt: "2026-12-02T12:00:00Z" });
    await abono(a, 3_000, "2026-12-03T12:00:00Z");
    const b = await pedido({ status: "confirmado", totalMinor: 5_000, confirmedAt: "2026-12-02T12:00:00Z" });
    await abono(b, 5_000, "2026-12-03T12:00:00Z");
    await pedido({ status: "preparando", totalMinor: 7_000, confirmedAt: "2026-12-02T12:00:00Z" });
    const d = await pedido({ status: "entregado", totalMinor: 4_000, confirmedAt: "2026-12-02T12:00:00Z" });
    await abono(d, 1_000, "2026-12-03T12:00:00Z");
    // Cancelado y borrador no tienen saldo por cobrar en Pedidos.
    const e = await pedido({ status: "cancelado", totalMinor: 6_000, confirmedAt: "2026-12-02T12:00:00Z", cancellationAt: "2026-12-04T12:00:00Z", event: true });
    await abono(e, 1_000, "2026-12-03T12:00:00Z");
    await pedido({ status: "borrador", totalMinor: 2_000 });

    const bloque = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-31"), "MXN");
    const saldos = await saldosPendientes(org1);
    const totalPedidos = saldos.orders.reduce((a, o) => a + o.saldoMinor, 0);
    expect(mxn(bloque).porCobrarMinor).toBe(totalPedidos);
    expect(mxn(bloque).porCobrarMinor).toBe(7_000 + 7_000 + 3_000);
  });

  it("sin permiso para ver pedidos la API no devuelve las cifras (pedidos: null)", async () => {
    vi.mocked(requireSession).mockResolvedValue({
      organizationId: org1,
      userId,
      role: "custom",
      efectivos: {
        permitidos: ["resultados.ver"],
      },
    } as never);
    const { GET } = await import("@/app/api/analytics/sales/route");
    const res = await GET(new Request("http://localhost/api/analytics/sales?from=2026-12-01&to=2026-12-31"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { pedidos: unknown };
    expect(body.pedidos).toBeNull();
  });

  it("sin permiso para resultados la ruta responde 403 y con PEDIDOS apagado devuelve pedidos: null", async () => {
    const { GET } = await import("@/app/api/analytics/sales/route");
    vi.mocked(requireSession).mockResolvedValue({
      organizationId: org1,
      userId,
      role: "custom",
      efectivos: { permitidos: ["pedidos.ver"] },
    } as never);
    const prohibido = await GET(new Request("http://localhost/api/analytics/sales?from=2026-12-01&to=2026-12-31"));
    expect(prohibido.status).toBe(403);

    vi.mocked(requireSession).mockResolvedValue({ organizationId: org1, userId, role: "owner" });
    vi.stubEnv("PEDIDOS", "off");
    const apagado = await GET(new Request("http://localhost/api/analytics/sales?from=2026-12-01&to=2026-12-31"));
    vi.unstubAllEnvs();
    expect(apagado.status).toBe(200);
    const body = (await apagado.json()) as { pedidos: unknown };
    expect(body.pedidos).toBeNull();
  });
});
