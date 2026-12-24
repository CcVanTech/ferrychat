import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { bucketsDelPeriodo, type PedidosBlockDto, type PedidosMonedaDto, type PedidosSerieDto } from "@/lib/analytics";
import { pedidoConSaldo, sumaDeAbonos } from "@/server/orders/pagos";
import { datosDeDevolucionDePedidos } from "@/server/orders/devoluciones";
import type { ResolvedPeriod } from "@/server/analytics/period";
import { notLabContact } from "@/server/analytics/shared";
import { pedidoLegibleSinJoin } from "@/server/orders/historial-comercial";

/**
 * #14 — El dinero de Resultados sale de Pedidos, no de los leads.
 *
 * Reglas aprobadas por el dueño:
 *  - Vendido = confirmado − cancelado, cada uno en SU fecha. Una venta de
 *    noviembre sigue en noviembre aunque se cancele en diciembre; la
 *    cancelación pega en diciembre (puede dejar Vendido negativo).
 *  - Confirmado usa `confirmedAt` y el `totalMinor` actual; un pedido reabierto
 *    y reconfirmado cuenta una sola vez, en su última confirmación. Un borrador
 *    nunca cuenta como venta, aunque conserve `confirmedAt`.
 *  - Cancelado usa el último `order_status_event` con `to_status = 'cancelado'`
 *    y `from_status` confirmado/preparando de los pedidos HOY cancelados que
 *    estuvieron confirmados. Un borrador cancelado no cuenta. Un cancelado sin
 *    esa fecha no se inventa: se cuenta aparte y no entra ni como venta ni como
 *    cancelación.
 *  - Cobrado = abonos vigentes − devoluciones vigentes, cada uno por su fecha,
 *    aunque el pedido esté cancelado. Se suma en consultas separadas para no
 *    duplicar filas. Las devoluciones bajan Cobrado, nunca Vendido.
 *  - Por cobrar hoy y Por devolver hoy son el AHORA, con las mismas reglas que
 *    Pedidos (`pedidoConSaldo` y `resumenDeDevolucion`).
 *  - Cada moneda va por separado y nunca se suma con otra.
 */

const { customerOrder: pedido, orderPayment: pago, orderRefund: devolucion, orderStatusEvent: evento } = schema;

/** Solo interno/pruebas: permite ejecutar las lecturas en una transacción con rollback. */
type DbPedidos = ReturnType<typeof getDb>;

/** Referencia calificada: en SELECT de una sola tabla drizzle quitaría la tabla. */
const PEDIDO_ID = sql.raw(`"customer_order"."id"`);
const PEDIDO_CONV = sql.raw(`"customer_order"."conversation_id"`);
const ESTADOS_CANCELACION_VALIDA = ["confirmado", "preparando"] as const;

function visibleSinLab(organizationId: string) {
  // 118 — Un pedido desvinculado (`contact_id` NULL) de una persona real debe
  // seguir contando: `notLabContact(NULL)` es verdadero; lo hacemos explícito
  // para que un cambio futuro no convierta NULL en exclusión. La exclusión de
  // Laboratorio se mantiene por contacto y por conversación de prueba. Si se
  // desvincula también la conversación, la procedencia de laboratorio ya no es
  // demostrable: el ejecutor futuro deberá bloqueo previo (ver spec 118).
  const sinContacto = isNull(pedido.contactId);
  return and(
    pedidoLegibleSinJoin(organizationId),
    or(sinContacto, notLabContact(pedido.contactId))!,
    sql`not exists (
      select 1 from "conversation" lab
      where lab."id" = ${PEDIDO_CONV}
        and lab."organization_id" = ${organizationId}
        and lab."is_test" = true
    )`
  );
}

/** El último evento de cancelación cuenta solo si venía de confirmado o preparando. */
function eventoCancelacionValido(organizationId: string) {
  return sql`exists (
    select 1 from "order_status_event" ose
    where ose."order_id" = ${PEDIDO_ID}
      and ose."organization_id" = ${organizationId}
      and ose."to_status" = 'cancelado'
      and ose."from_status" in ('confirmado', 'preparando')
  )`;
}

function bucketExpr(column: SQL | ReturnType<typeof sql>, timezone: string, byMonth: boolean): SQL<string> {
  const format = byMonth ? "YYYY-MM" : "YYYY-MM-DD";
  return sql<string>`to_char((${column} at time zone 'UTC' at time zone ${timezone}), ${format})`;
}

export type FilaConfirmado = { currency: string; totalMinor: number };
export type FilaCancelado = { currency: string; totalMinor: number; antesMinor: number };

export type FilasPedidos = {
  confirmado: FilaConfirmado[];
  cancelado: FilaCancelado[];
  recibido: FilaConfirmado[];
  devuelto: FilaConfirmado[];
  porCobrar: FilaConfirmado[];
  porDevolver: FilaConfirmado[];
};

export type AnteriorPorMoneda = Record<string, { vendidoMinor: number; cobradoMinor: number }>;

/**
 * Combinación PURA de las filas agrupadas por moneda. Calcula Vendido y
 * Cobrado y deja la moneda del negocio siempre presente (aunque sea en cero),
 * sin mezclar jamás dos monedas.
 */
export function armarPedidosPorMoneda(
  filas: FilasPedidos,
  businessCurrency: string,
  anterior: AnteriorPorMoneda = {}
): PedidosMonedaDto[] {
  const porMoneda = new Map<string, {
    confirmadoMinor: number;
    canceladoMinor: number;
    canceladoAntesMinor: number;
    recibidoMinor: number;
    devueltoMinor: number;
    porCobrarMinor: number;
    porDevolverMinor: number;
  }>();

  const obtener = (currency: string) => {
    let acumulado = porMoneda.get(currency);
    if (!acumulado) {
      acumulado = {
        confirmadoMinor: 0,
        canceladoMinor: 0,
        canceladoAntesMinor: 0,
        recibidoMinor: 0,
        devueltoMinor: 0,
        porCobrarMinor: 0,
        porDevolverMinor: 0,
      };
      porMoneda.set(currency, acumulado);
    }
    return acumulado;
  };

  obtener(businessCurrency);
  for (const fila of filas.confirmado) obtener(fila.currency).confirmadoMinor += fila.totalMinor;
  for (const fila of filas.cancelado) {
    const acumulado = obtener(fila.currency);
    acumulado.canceladoMinor += fila.totalMinor;
    acumulado.canceladoAntesMinor += fila.antesMinor;
  }
  for (const fila of filas.recibido) obtener(fila.currency).recibidoMinor += fila.totalMinor;
  for (const fila of filas.devuelto) obtener(fila.currency).devueltoMinor += fila.totalMinor;
  for (const fila of filas.porCobrar) obtener(fila.currency).porCobrarMinor += fila.totalMinor;
  for (const fila of filas.porDevolver) obtener(fila.currency).porDevolverMinor += fila.totalMinor;

  return [...porMoneda.entries()]
    .map(([currency, m]) => ({
      currency,
      vendidoMinor: m.confirmadoMinor - m.canceladoMinor,
      confirmadoMinor: m.confirmadoMinor,
      canceladoMinor: m.canceladoMinor,
      canceladoAntesMinor: m.canceladoAntesMinor,
      cobradoMinor: m.recibidoMinor - m.devueltoMinor,
      recibidoMinor: m.recibidoMinor,
      devueltoMinor: m.devueltoMinor,
      porCobrarMinor: m.porCobrarMinor,
      porDevolverMinor: m.porDevolverMinor,
      vendidoAnteriorMinor: anterior[currency]?.vendidoMinor ?? 0,
      cobradoAnteriorMinor: anterior[currency]?.cobradoMinor ?? 0,
    }))
    .sort((a, b) => {
      if (a.currency === businessCurrency) return -1;
      if (b.currency === businessCurrency) return 1;
      return a.currency.localeCompare(b.currency);
    });
}

/** Suma exacta de la serie al indicador: pura para probar contra Postgres. */
export function sumarSerie(series: readonly PedidosSerieDto[], campo: "vendidoMinor" | "cobradoMinor"): number {
  return series.reduce((total, punto) => total + punto[campo], 0);
}

function bigintNumber(valor: string | number | null | undefined): number {
  const n = Number(valor ?? 0);
  return Number.isFinite(n) ? n : 0;
}

type FilaMovimiento = { bucket: string; currency: string; totalMinor: string | number };
type FilaCancelacion = { bucket: string; currency: string; totalMinor: string | number; antesMinor: string | number };
type Movimientos = {
  confirmado: FilaMovimiento[];
  cancelado: FilaCancelacion[];
  recibido: FilaMovimiento[];
  devuelto: FilaMovimiento[];
};

async function movimientosDelRango(
  organizationId: string,
  start: Date,
  end: Date,
  timezone: string,
  porMes: boolean,
  sinLab: ReturnType<typeof visibleSinLab>,
  db: DbPedidos
): Promise<Movimientos> {
  const motivoCancelacion = eventoCancelacionValido(organizationId);
  const [confirmado, cancelado, recibido, devuelto] = await Promise.all([
    db
      .select({
        bucket: bucketExpr(sql`${pedido.confirmedAt}`, timezone, porMes),
        currency: pedido.currency,
        totalMinor: sql<string>`coalesce(sum(${pedido.totalMinor}), 0)::bigint`,
      })
      .from(pedido)
      .where(
        scoped(
          pedido.organizationId,
          organizationId,
          gte(pedido.confirmedAt, start),
          lt(pedido.confirmedAt, end),
          inArray(pedido.status, ["confirmado", "preparando", "entregado", "cancelado"]),
          sql`(${pedido.status} <> 'cancelado' or ${motivoCancelacion})`,
          sinLab
        )
      )
      .groupBy(sql`1`, pedido.currency),
    ultimasCancelaciones(db, organizationId, start, end, timezone, porMes, sinLab),
    db
      .select({
        bucket: bucketExpr(sql`${pago.paidAt}`, timezone, porMes),
        currency: pedido.currency,
        totalMinor: sql<string>`coalesce(sum(${pago.amountMinor}), 0)::bigint`,
      })
      .from(pago)
      .innerJoin(
        pedido,
        and(eq(pedido.id, pago.orderId), eq(pedido.organizationId, pago.organizationId))
      )
      .where(
        scoped(
          pago.organizationId,
          organizationId,
          isNull(pago.voidedAt),
          gte(pago.paidAt, start),
          lt(pago.paidAt, end),
          eq(pedido.organizationId, organizationId),
          sinLab
        )
      )
      .groupBy(sql`1`, pedido.currency),
    db
      .select({
        bucket: bucketExpr(sql`${devolucion.paidAt}`, timezone, porMes),
        currency: pedido.currency,
        totalMinor: sql<string>`coalesce(sum(${devolucion.amountMinor}), 0)::bigint`,
      })
      .from(devolucion)
      .innerJoin(
        pedido,
        and(eq(pedido.id, devolucion.orderId), eq(pedido.organizationId, devolucion.organizationId))
      )
      .where(
        scoped(
          devolucion.organizationId,
          organizationId,
          isNull(devolucion.voidedAt),
          gte(devolucion.paidAt, start),
          lt(devolucion.paidAt, end),
          eq(pedido.organizationId, organizationId),
          sinLab
        )
      )
      .groupBy(sql`1`, pedido.currency),
  ]);
  return { confirmado, cancelado, recibido, devuelto };
}

export async function pedidosBlock(
  organizationId: string,
  period: ResolvedPeriod,
  businessCurrency: string,
  /** Solo interno/pruebas: lectura en una transacción con rollback. */
  db: DbPedidos = getDb()
): Promise<PedidosBlockDto> {
  const { start, end, previousStart, previousEnd, timezone } = period;
  const porMes = period.dto.granularity === "month";
  const sinLab = visibleSinLab(organizationId);

  const [actual, anterior, porCobrarRows, canceladosSinEvento, porDevolver] = await Promise.all([
    movimientosDelRango(organizationId, start, end, timezone, porMes, sinLab, db),
    movimientosDelRango(organizationId, previousStart, previousEnd, timezone, porMes, sinLab, db),
    db
      .select({
        currency: pedido.currency,
        totalMinor: sql<string>`coalesce(sum(${pedido.totalMinor} - ${sumaDeAbonos(organizationId, PEDIDO_ID)}), 0)::bigint`,
      })
      .from(pedido)
      .where(scoped(pedido.organizationId, organizationId, pedidoConSaldo(organizationId), sinLab))
      .groupBy(pedido.currency),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(pedido)
      .where(
        scoped(
          pedido.organizationId,
          organizationId,
          eq(pedido.status, "cancelado"),
          isNotNull(pedido.confirmedAt),
          sql`not ${eventoCancelacionValido(organizationId)}`,
          sinLab
        )
      ),
    porDevolverAhora(organizationId, sinLab, db),
  ]);

  const filas: FilasPedidos = {
    confirmado: actual.confirmado.map((r) => ({ currency: r.currency, totalMinor: bigintNumber(r.totalMinor) })),
    cancelado: actual.cancelado.map((r) => ({
      currency: r.currency,
      totalMinor: bigintNumber(r.totalMinor),
      antesMinor: bigintNumber(r.antesMinor),
    })),
    recibido: actual.recibido.map((r) => ({ currency: r.currency, totalMinor: bigintNumber(r.totalMinor) })),
    devuelto: actual.devuelto.map((r) => ({ currency: r.currency, totalMinor: bigintNumber(r.totalMinor) })),
    porCobrar: porCobrarRows.map((r) => ({ currency: r.currency, totalMinor: bigintNumber(r.totalMinor) })),
    porDevolver,
  };

  const anteriorMap: AnteriorPorMoneda = {};
  const acumularAnterior = (currency: string) => {
    if (!anteriorMap[currency]) anteriorMap[currency] = { vendidoMinor: 0, cobradoMinor: 0 };
    return anteriorMap[currency]!;
  };
  for (const r of anterior.confirmado) acumularAnterior(r.currency).vendidoMinor += bigintNumber(r.totalMinor);
  for (const r of anterior.cancelado) acumularAnterior(r.currency).vendidoMinor -= bigintNumber(r.totalMinor);
  for (const r of anterior.recibido) acumularAnterior(r.currency).cobradoMinor += bigintNumber(r.totalMinor);
  for (const r of anterior.devuelto) acumularAnterior(r.currency).cobradoMinor -= bigintNumber(r.totalMinor);

  return {
    monedas: armarPedidosPorMoneda(filas, businessCurrency, anteriorMap),
    series: armarSeriePedidos(actual, businessCurrency, period),
    canceladosSinEvento: canceladosSinEvento[0]?.n ?? 0,
  };
}

/** Serie diaria (o por bucket del periodo) de la moneda del negocio. */
export function armarSeriePedidos(
  movimientos: Movimientos,
  businessCurrency: string,
  period: Pick<ResolvedPeriod, "dto">
): PedidosSerieDto[] {
  const mapa = new Map<string, { vendidoMinor: number; cobradoMinor: number }>();
  const obtener = (bucket: string) => {
    let fila = mapa.get(bucket);
    if (!fila) {
      fila = { vendidoMinor: 0, cobradoMinor: 0 };
      mapa.set(bucket, fila);
    }
    return fila;
  };
  for (const r of movimientos.confirmado) {
    if (r.currency === businessCurrency) obtener(r.bucket).vendidoMinor += bigintNumber(r.totalMinor);
  }
  for (const r of movimientos.cancelado) {
    if (r.currency === businessCurrency) obtener(r.bucket).vendidoMinor -= bigintNumber(r.totalMinor);
  }
  for (const r of movimientos.recibido) {
    if (r.currency === businessCurrency) obtener(r.bucket).cobradoMinor += bigintNumber(r.totalMinor);
  }
  for (const r of movimientos.devuelto) {
    if (r.currency === businessCurrency) obtener(r.bucket).cobradoMinor -= bigintNumber(r.totalMinor);
  }
  return bucketsDelPeriodo(period.dto).map((bucket) => ({
    bucket,
    vendidoMinor: mapa.get(bucket)?.vendidoMinor ?? 0,
    cobradoMinor: mapa.get(bucket)?.cobradoMinor ?? 0,
  }));
}

/** Pedidos hoy cancelados que estuvieron confirmados, por su ÚLTIMA cancelación válida. */
async function ultimasCancelaciones(
  db: DbPedidos,
  organizationId: string,
  start: Date,
  end: Date,
  timezone: string,
  porMes: boolean,
  sinLab: ReturnType<typeof visibleSinLab>
): Promise<FilaCancelacion[]> {
  const ultimos = db
    .selectDistinctOn([evento.orderId], {
      orderId: evento.orderId,
      at: evento.occurredAt,
    })
    .from(evento)
    .where(
      scoped(
        evento.organizationId,
        organizationId,
        eq(evento.toStatus, "cancelado"),
        inArray(evento.fromStatus, [...ESTADOS_CANCELACION_VALIDA])
      )
    )
    .orderBy(evento.orderId, desc(evento.occurredAt), desc(evento.id))
    .as("ultimos");

  return db
    .select({
      bucket: bucketExpr(sql`${ultimos.at}`, timezone, porMes),
      currency: pedido.currency,
      totalMinor: sql<string>`coalesce(sum(${pedido.totalMinor}), 0)::bigint`,
      antesMinor: sql<string>`coalesce(sum(${pedido.totalMinor}) filter (where ${pedido.confirmedAt} < ${start.toISOString()}::timestamp), 0)::bigint`,
    })
    .from(ultimos)
    .innerJoin(
      pedido,
      and(eq(pedido.id, ultimos.orderId), eq(pedido.organizationId, organizationId))
    )
    .where(
      scoped(
        pedido.organizationId,
        organizationId,
        gte(ultimos.at, start),
        lt(ultimos.at, end),
        eq(pedido.status, "cancelado"),
        isNotNull(pedido.confirmedAt),
        sinLab
      )
    )
    .groupBy(sql`1`, pedido.currency);
}

/** Lo pendiente de devolver AHORA, con `resumenDeDevolucion` de Pedidos. */
async function porDevolverAhora(
  organizationId: string,
  sinLab: ReturnType<typeof visibleSinLab>,
  db: DbPedidos
): Promise<FilaConfirmado[]> {
  const conAbonos = await db
    .select({
      id: pedido.id,
      status: pedido.status,
      currency: pedido.currency,
      pagadoMinor: sumaDeAbonos(organizationId, PEDIDO_ID),
    })
    .from(pedido)
    .where(
      scoped(
        pedido.organizationId,
        organizationId,
        eq(pedido.status, "cancelado"),
        sql`${sumaDeAbonos(organizationId, PEDIDO_ID)} > 0`,
        sinLab
      )
    );

  if (conAbonos.length === 0) return [];

  const porPedido = await datosDeDevolucionDePedidos({
    organizationId,
    pedidos: conAbonos.map((p) => ({
      id: p.id,
      status: p.status,
      pagadoMinor: p.pagadoMinor,
    })),
    role: null,
    db,
  });
  if (!porPedido) return [];

  const porMoneda = new Map<string, number>();
  for (const p of conAbonos) {
    const resumen = porPedido.get(p.id)?.resumen;
    if (!resumen || resumen.porDevolverMinor <= 0) continue;
    porMoneda.set(p.currency, (porMoneda.get(p.currency) ?? 0) + resumen.porDevolverMinor);
  }
  return [...porMoneda.entries()].map(([currency, totalMinor]) => ({ currency, totalMinor }));
}
