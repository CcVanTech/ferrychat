import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/lib/db";
import { newId, newOrderId } from "@/lib/db/ids";
import { resolvePeriod } from "@/server/analytics/period";
import { pedidosBlock, sumarSerie } from "@/server/analytics/pedidos";
import * as pedidosAnalytics from "@/server/analytics/pedidos";
import * as resumenBandeja from "@/server/inbox/resumen";
import { adsBlock } from "@/server/analytics/ads";
import { hygieneBlock } from "@/server/analytics/hygiene";
import { salesBlock } from "@/server/analytics/sales";
import { guardarAjustesDePagos, saldosPendientes } from "@/server/orders/pagos";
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

async function abono(orderId: string, amountMinor: number, paidAt: string, org = org1, voidedAt?: string, method = "efectivo") {
  await db().insert(schema.orderPayment).values({
    id: newId("orderPayment"),
    organizationId: org,
    orderId,
    amountMinor,
    method,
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
      pedidosNetos: -1,
      ticketPromedioMinor: null,
      productos: [{ key: null, label: "Otros", totalMinor: -10_000 }],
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
    expect(bloque.pedidosPorEntregar).toBe(3); // Incluye el confirmado ya pagado; no el entregado con saldo.
  });

  it("ordena las ventanas de Hoy por vencimiento real del canal y excluye Laboratorio", async () => {
    const ahora = new Date("2026-12-23T12:00:00Z");
    const filas = [
      { channel: "whatsapp", horas: 21, isTest: false },
      { channel: "tiktok", horas: 47, isTest: false },
      { channel: "whatsapp", horas: 47, isTest: false }, // Vencida.
      { channel: "tiktok", horas: 47.5, isTest: true },
    ] as const;
    const [wa, tt] = await Promise.all(filas.map(async (f) => {
      const id = newId("conversation");
      await db().insert(schema.conversation).values({
        id, organizationId: org1, contactId: await contacto(org1), channel: f.channel,
        isTest: f.isTest, lastInboundAt: new Date(ahora.getTime() - f.horas * 3_600_000),
      });
      return id;
    }));
    const hoy = await hygieneBlock(org1, "MXN", ahora);
    expect(hoy.closingWindows.map(({ conversationId, hoursLeft }) => [conversationId, hoursLeft])).toEqual([[tt, 1], [wa, 3]]);
  });

  it("cuadra productos, formas y deudores por moneda y la insignia no sigue al rango", async () => {
    const fecha = "2026-12-03T12:00:00Z";
    const ids = Array.from({ length: 7 }, () => newId("inventoryItem"));
    const lineas = ids.map((id, i) => ({
      organizationId: org1, id, sku: id, name: `Producto ${i}`, unit: "u", priceMinor: 1000,
    }));
    await db().insert(schema.inventoryItem).values(lineas);
    const linea = async (orderId: string, indice: number, descuento = 100, iva = 50) => {
      const { id: inventoryItemId, sku, name, unit } = lineas[indice]!;
      await db().insert(schema.customerOrderLine).values({
        id: `${orderId}_linea`, orderId, organizationId: org1, inventoryItemId, sku, name, unit,
        quantity: 1, unitPriceMinor: 1000, lineSubtotalMinor: 1000, lineDiscountMinor: descuento, lineTaxMinor: iva,
      });
    };
    const primera = await pedido({ status: "confirmado", confirmedAt: fecha, totalMinor: 1150 });
    await linea(primera, 0, 0, 150);
    await pedido({ status: "entregado", confirmedAt: fecha, totalMinor: 500 }); // sin línea
    for (let i = 1; i <= 5; i++) {
      const id = await pedido({ contact: await contacto(org1), status: "confirmado", confirmedAt: fecha, totalMinor: 950 });
      await linea(id, i);
    }
    const vieja = await pedido({ status: "cancelado", confirmedAt: "2026-11-20T12:00:00Z", cancellationAt: fecha, totalMinor: 950 });
    await linea(vieja, 6);
    await pedido({ status: "confirmado", currency: "USD", confirmedAt: fecha, totalMinor: 120 });
    const lab = await contacto(org1);
    await db().insert(schema.conversation).values({ id: newId("conversation"), organizationId: org1, contactId: lab, isTest: true, unreadCount: 200 });
    await pedido({ contact: lab, status: "confirmado", confirmedAt: fecha, totalMinor: 8000 });
    await pedido({ organizationId: org2, contact: contact2, status: "confirmado", confirmedAt: fecha, totalMinor: 7000 });
    await guardarAjustesDePagos(org1, {
      methods: [{ key: "efectivo", label: "Caja", active: false }],
      transfer: { bank: "", accountType: "", accountNumber: "", holder: "", holderId: "", note: "" },
    });
    await Promise.all([
      abono(primera, 100, fecha), abono(primera, 33, fecha, org1, undefined, "bono_antiguo"),
      abono(primera, 46, fecha, org1, fecha), devolucion(vieja, 25, fecha),
    ]);
    const bloque = await pedidosBlock(org1, periodo("2026-12-01", "2026-12-15"), "MXN");
    const fuera = await pedidosBlock(org1, periodo("2026-10-01", "2026-10-15"), "MXN");
    const m = mxn(bloque);
    expect(m).toMatchObject({
      vendidoMinor: 5450, pedidosConfirmados: 7, pedidosCancelados: 1, pedidosNetos: 6, ticketPromedioMinor: 908,
      ticketPromedioAnteriorMinor: 950, pagosRecibidos: 2, recibidoMinor: 133, cobradoMinor: 108,
      formasDePago: [{ key: "efectivo", label: "Caja", totalMinor: 100 }, { key: "bono_antiguo", label: "Bono antiguo", totalMinor: 33 }],
    });
    expect(m.productos.map((p) => p.totalMinor)).toEqual([1150, 950, 950, 950, 950, 500]);
    expect(m.productos.at(-1)?.key).toBeNull();
    expect(m.deudores).toMatchObject({ totalClientes: 6, otrosMinor: 950 });
    expect(m.deudores.clientes).toHaveLength(5);
    expect(m.deudores.clientes[0]).toMatchObject({ contactId, saldoMinor: 1517 });
    expect(m.porCobrarMinor).toBe(6267);
    expect(bloque.monedas[1]).toMatchObject({ currency: "USD", porCobrarMinor: 120, deudores: { totalClientes: 1 } });
    expect(bloque.pedidosConSaldo).toBe(8);
    expect(bloque.pedidosConSaldo).toBe((await saldosPendientes(org1, undefined, true)).count);
    expect(fuera.pedidosConSaldo).toBe(bloque.pedidosConSaldo);
    expect(bloque.pedidosPorEntregar).toBe(7);
    expect(fuera.pedidosPorEntregar).toBe(bloque.pedidosPorEntregar);
    expect(sumarSerie(bloque.seriesPorMoneda.USD!, "vendidoMinor")).toBe(120);
    expect(mxn(fuera).deudores).toEqual(m.deudores);
    expect(mxn(fuera)).toMatchObject({ formasDePago: [], productos: [], ticketPromedioMinor: null });
  });

  it("14 prospectos sin historial entran en la cohorte y Ganado actual no inventa cierres", async () => {
    const ids = ["inicio", "avance", "ganado", "perdido"].map((s) => `${org1}_${s}`);
    await db().insert(schema.pipelineStage).values((["open", "open", "won", "lost"] as const).map((kind, position) => (
      { id: ids[position]!, name: `Etapa ${position}`, position, kind, organizationId: org1 }
    )));
    const etapaPorLead = [...Array<number>(8).fill(0), 1, 1, 1, 2, 2, 3];
    const fecha = new Date("2026-12-03T12:00:00Z");
    const contactos = await Promise.all(etapaPorLead.map(() => contacto(org1)));
    await db().insert(schema.lead).values(contactos.map((contactId, i) => ({
      id: newId("lead"), organizationId: org1, contactId, stageId: ids[etapaPorLead[i]!]!, createdAt: fecha,
    })));
    const range = periodo("2026-12-01", "2026-12-15");
    const [ventas, origen] = await Promise.all([salesBlock(org1, range, "MXN"), adsBlock(org1, range)]);
    expect(ventas.kpis.newLeads.current).toBe(14);
    expect(ventas.funnel.map((s) => s.reached)).toEqual([14, 3, 2]);
    expect(ventas.cohortWinRate).toMatchObject({ value: 14, sample: 14 });
    expect(ventas.kpis.won.current).toBe(0);
    expect(origen.sources.reduce((n, f) => n + f.leads, 0)).toBe(14);
    expect(origen.sources.reduce((n, f) => n + f.won, 0)).toBe(2);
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
    const body = (await res.json()) as { pedidos: unknown; mensajesSinLeer: unknown };
    expect(body.pedidos).toBeNull();
    expect(body.mensajesSinLeer).toBeNull();
  });

  it("consulta pedidos y mensajes solo con sus permisos independientes y la bandera", async () => {
    const pedidos = vi.spyOn(pedidosAnalytics, "pedidosBlock");
    const bandeja = vi.spyOn(resumenBandeja, "contarMensajesSinLeer");
    const { GET } = await import("@/app/api/analytics/sales/route");
    const pedir = async (...permisos: string[]) => {
      vi.mocked(requireSession).mockResolvedValue({
        organizationId: org1, userId, role: "custom",
        efectivos: { permitidos: ["resultados.ver", ...permisos] },
      } as never);
      const r = await GET(new Request("http://localhost/api/analytics/sales?from=2026-12-01&to=2026-12-15"));
      expect(r.status).toBe(200);
      return r.json();
    };
    try {
      vi.stubEnv("PEDIDOS", "on");
      expect(await pedir()).toMatchObject({ pedidos: null, mensajesSinLeer: null });
      expect(pedidos).not.toHaveBeenCalled();
      expect(bandeja).not.toHaveBeenCalled();
      await db().insert(schema.conversation).values({
        id: newId("conversation"), organizationId: org1, contactId, unreadCount: 4,
      });
      expect(await pedir("conversaciones.ver")).toMatchObject({ pedidos: null, mensajesSinLeer: 4 });
      expect(pedidos).not.toHaveBeenCalled();
      expect(bandeja).toHaveBeenCalledTimes(1);
      expect(await pedir("pedidos.ver")).toMatchObject({ pedidos: { pedidosConSaldo: 0 }, mensajesSinLeer: null });
      expect(pedidos).toHaveBeenCalledTimes(1);
      expect(bandeja).toHaveBeenCalledTimes(1);
      vi.stubEnv("PEDIDOS", "off");
      expect(await pedir("pedidos.ver")).toMatchObject({ pedidos: null, mensajesSinLeer: null });
      expect(pedidos).toHaveBeenCalledTimes(1);
    } finally {
      vi.stubEnv("PEDIDOS", "on");
      pedidos.mockRestore();
      bandeja.mockRestore();
    }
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
