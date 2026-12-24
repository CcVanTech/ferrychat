import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { PedidosBlockDto, PedidosMonedaDto } from "@/lib/analytics";
import { pedidoConSaldo, sumaDeAbonos } from "@/server/orders/pagos";
import { datosDeDevolucionDePedidos } from "@/server/orders/devoluciones";
import type { ResolvedPeriod } from "@/server/analytics/period";
import { notLabContact } from "@/server/analytics/shared";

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
 *    de los pedidos HOY cancelados que estuvieron confirmados. Un borrador
 *    cancelado no cuenta. Un cancelado sin evento no se inventa fecha: se
 *    cuenta aparte y no entra ni como venta ni como cancelación.
 *  - Cobrado = abonos vigentes − devoluciones vigentes, cada uno por su fecha,
 *    aunque el pedido esté cancelado. Se suma en consultas separadas para no
 *    duplicar filas. Las devoluciones bajan Cobrado, nunca Vendido.
 *  - Por cobrar hoy y Por devolver hoy son el AHORA, con las mismas reglas que
 *    Pedidos (`pedidoConSaldo` y `resumenDeDevolucion`).
 *  - Cada moneda va por separado y nunca se suma con otra.
 */

const { customerOrder: pedido, orderPayment: pago, orderRefund: devolucion, orderStatusEvent: evento } = schema;

/** Referencia calificada: en SELECT de una sola tabla drizzle quitaría la tabla. */
const PEDIDO_ID = sql.raw(`"customer_order"."id"`);
const PEDIDO_CONV = sql.raw(`"customer_order"."conversation_id"`);

function visibleSinLab(organizationId: string) {
  return and(
    notLabContact(pedido.contactId),
    sql`not exists (
      select 1 from "conversation" lab
      where lab."id" = ${PEDIDO_CONV}
        and lab."organization_id" = ${organizationId}
        and lab."is_test" = true
    )`
  );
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

/**
 * Combinación PURA de las filas agrupadas por moneda. Calcula Vendido y
 * Cobrado y deja la moneda del negocio siempre presente (aunque sea en cero),
 * sin mezclar jamás dos monedas.
 */
export function armarPedidosPorMoneda(
  filas: FilasPedidos,
  businessCurrency: string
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
    }))
    .sort((a, b) => {
      if (a.currency === businessCurrency) return -1;
      if (b.currency === businessCurrency) return 1;
      return a.currency.localeCompare(b.currency);
    });
}

function bigintNumber(valor: string | number | null | undefined): number {
  const n = Number(valor ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export async function pedidosBlock(
  organizationId: string,
  period: ResolvedPeriod,
  businessCurrency: string
): Promise<PedidosBlockDto> {
  const { start, end } = period;
  const sinLab = visibleSinLab(organizationId);

  const eventoCancelacion = sql`exists (
    select 1 from "order_status_event" ose
    where ose."order_id" = ${PEDIDO_ID}
      and ose."organization_id" = ${organizationId}
      and ose."to_status" = 'cancelado'
  )`;

  const [confirmadoRows, canceladoRows, recibidoRows, devueltoRows, porCobrarRows, canceladosSinEvento, porDevolver] =
    await Promise.all([
      getDb()
        .select({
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
            sql`(${pedido.status} <> 'cancelado' or ${eventoCancelacion})`,
            sinLab
          )
        )
        .groupBy(pedido.currency),
      ultimasCancelaciones(getDb(), organizationId, start, end, sinLab),
      getDb()
        .select({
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
        .groupBy(pedido.currency),
      getDb()
        .select({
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
        .groupBy(pedido.currency),
      getDb()
        .select({
          currency: pedido.currency,
          totalMinor: sql<string>`coalesce(sum(${pedido.totalMinor} - ${sumaDeAbonos(organizationId, PEDIDO_ID)}), 0)::bigint`,
        })
        .from(pedido)
        .where(
          scoped(
            pedido.organizationId,
            organizationId,
            pedidoConSaldo(organizationId),
            sinLab
          )
        )
        .groupBy(pedido.currency),
      getDb()
        .select({ n: sql<number>`count(*)::int` })
        .from(pedido)
        .where(
          scoped(
            pedido.organizationId,
            organizationId,
            eq(pedido.status, "cancelado"),
            isNotNull(pedido.confirmedAt),
            sql`not ${eventoCancelacion}`,
            sinLab
          )
        ),
      porDevolverAhora(organizationId, sinLab),
    ]);

  return {
    monedas: armarPedidosPorMoneda(
      {
        confirmado: confirmadoRows.map((r) => ({
          currency: r.currency,
          totalMinor: bigintNumber(r.totalMinor),
        })),
        cancelado: canceladoRows.map((r) => ({
          currency: r.currency,
          totalMinor: bigintNumber(r.totalMinor),
          antesMinor: bigintNumber(r.antesMinor),
        })),
        recibido: recibidoRows.map((r) => ({
          currency: r.currency,
          totalMinor: bigintNumber(r.totalMinor),
        })),
        devuelto: devueltoRows.map((r) => ({
          currency: r.currency,
          totalMinor: bigintNumber(r.totalMinor),
        })),
        porCobrar: porCobrarRows.map((r) => ({
          currency: r.currency,
          totalMinor: bigintNumber(r.totalMinor),
        })),
        porDevolver,
      },
      businessCurrency
    ),
    canceladosSinEvento: canceladosSinEvento[0]?.n ?? 0,
  };
}

/** Pedidos hoy cancelados que estuvieron confirmados, por su ÚLTIMA cancelación en el rango. */
async function ultimasCancelaciones(
  db: ReturnType<typeof getDb>,
  organizationId: string,
  start: Date,
  end: Date,
  sinLab: ReturnType<typeof visibleSinLab>
): Promise<Array<{ currency: string; totalMinor: string; antesMinor: string }>> {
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
        eq(evento.toStatus, "cancelado")
      )
    )
    .orderBy(evento.orderId, desc(evento.occurredAt), desc(evento.id))
    .as("ultimos");

  return db
    .select({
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
    .groupBy(pedido.currency);
}

/** Lo pendiente de devolver AHORA, con `resumenDeDevolucion` de Pedidos. */
async function porDevolverAhora(
  organizationId: string,
  sinLab: ReturnType<typeof visibleSinLab>
): Promise<FilaConfirmado[]> {
  const cancelados = await getDb()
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
        sinLab
      )
    );

  const conAbonos = cancelados.filter((p) => p.pagadoMinor > 0);
  if (conAbonos.length === 0) return [];

  const porPedido = await datosDeDevolucionDePedidos({
    organizationId,
    pedidos: conAbonos.map((p) => ({
      id: p.id,
      status: p.status,
      pagadoMinor: p.pagadoMinor,
    })),
    role: null,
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
