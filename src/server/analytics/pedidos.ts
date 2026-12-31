import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { bucketsDelPeriodo, type PedidosBlockDto, type PedidosMonedaDto, type PedidosSerieDto } from "@/lib/analytics";
import type { AjustesDePagos } from "@/lib/negocio-ajustes";
import { leerAjustesDePagos, pedidoConSaldo, sumaDeAbonos } from "@/server/orders/pagos";
import { datosDeDevolucionDePedidos } from "@/server/orders/devoluciones";
import type { ResolvedPeriod } from "@/server/analytics/period";
import { condicionContactoDelPedido, visibleSinLab } from "@/server/orders/historial-comercial";
import { armarDeudores, armarFormasDePago, armarProductos, MAX_DEUDORES, MAX_RANKING, ticketPromedio, type FilaDeudor } from "./pedidos-detalle";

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
type Db = ReturnType<typeof getDb>;
type DbPedidos = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Referencia calificada: en SELECT de una sola tabla drizzle quitaría la tabla. */
const PEDIDO_ID = sql.raw(`"customer_order"."id"`);
const ESTADOS_CANCELACION_VALIDA = ["confirmado", "preparando"] as const;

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

export type FilaConfirmado = { currency: string; totalMinor: number; n?: number };
export type FilaCancelado = FilaConfirmado & { antesMinor: number };

export type FilasPedidos = {
  confirmado: FilaConfirmado[];
  cancelado: FilaCancelado[];
  recibido: (FilaConfirmado & { method?: string })[];
  devuelto: FilaConfirmado[];
  porDevolver: FilaConfirmado[];
};

type MovimientoAnterior = { vendidoMinor: number; cobradoMinor: number; pedidosNetos: number; huboVentasAntes?: boolean; huboCobrosAntes?: boolean };
export type AnteriorPorMoneda = ReadonlyMap<string, MovimientoAnterior>;

type FilaProducto = { currency: string; key: string; label: string; totalMinor: number; unidades: number };

function porMoneda<T extends { currency: string }>(filas: readonly T[]) {
  const grupos = new Map<string, T[]>();
  for (const fila of filas) {
    const grupo = grupos.get(fila.currency);
    if (grupo) grupo.push(fila);
    else grupos.set(fila.currency, [fila]);
  }
  return grupos;
}

/**
 * Combinación PURA de las filas agrupadas por moneda. Calcula Vendido y
 * Cobrado y deja la moneda del negocio siempre presente (aunque sea en cero),
 * sin mezclar jamás dos monedas.
 */
export function armarPedidosPorMoneda(
  filas: FilasPedidos,
  businessCurrency: string,
  anterior: AnteriorPorMoneda = new Map(),
  detalle: {
    productos?: FilaProducto[];
    deudores?: (FilaDeudor & { currency: string })[];
    metodos?: AjustesDePagos["methods"];
  } = {}
): PedidosMonedaDto[] {
  const acumulados = new Map<string, {
    confirmadoMinor: number;
    canceladoMinor: number;
    canceladoAntesMinor: number;
    recibidoMinor: number;
    devueltoMinor: number;
    porDevolverMinor: number;
    pedidosConfirmados: number;
    pedidosCancelados: number;
    pagosRecibidos: number;
    abonos: { key: string; totalMinor: number }[];
  }>();

  const obtener = (currency: string) => {
    let acumulado = acumulados.get(currency);
    if (!acumulado) {
      acumulado = {
        confirmadoMinor: 0,
        canceladoMinor: 0,
        canceladoAntesMinor: 0,
        recibidoMinor: 0,
        devueltoMinor: 0,
        porDevolverMinor: 0,
        pedidosConfirmados: 0,
        pedidosCancelados: 0,
        pagosRecibidos: 0,
        abonos: [],
      };
      acumulados.set(currency, acumulado);
    }
    return acumulado;
  };

  obtener(businessCurrency);
  for (const fila of filas.confirmado) {
    const acumulado = obtener(fila.currency);
    acumulado.confirmadoMinor += fila.totalMinor;
    acumulado.pedidosConfirmados += fila.n ?? 0;
  }
  for (const fila of filas.cancelado) {
    const acumulado = obtener(fila.currency);
    acumulado.canceladoMinor += fila.totalMinor;
    acumulado.canceladoAntesMinor += fila.antesMinor;
    acumulado.pedidosCancelados += fila.n ?? 0;
  }
  for (const fila of filas.recibido) {
    const acumulado = obtener(fila.currency);
    acumulado.recibidoMinor += fila.totalMinor;
    acumulado.pagosRecibidos += fila.n ?? 0;
    acumulado.abonos.push({ key: fila.method ?? "", totalMinor: fila.totalMinor });
  }
  for (const fila of filas.devuelto) obtener(fila.currency).devueltoMinor += fila.totalMinor;
  for (const fila of filas.porDevolver) obtener(fila.currency).porDevolverMinor += fila.totalMinor;

  for (const currency of anterior.keys()) obtener(currency);
  const productos = porMoneda(detalle.productos ?? []);
  const deudores = porMoneda(detalle.deudores ?? []);
  for (const currency of deudores.keys()) obtener(currency);

  return [...acumulados.entries()]
    .map(([currency, m]): PedidosMonedaDto => {
      const vendidoMinor = m.confirmadoMinor - m.canceladoMinor;
      const pedidosNetos = m.pedidosConfirmados - m.pedidosCancelados;
      const previo = anterior.get(currency);
      const saldos = deudores.get(currency) ?? [];
      return {
        currency,
        vendidoMinor,
        confirmadoMinor: m.confirmadoMinor,
        canceladoMinor: m.canceladoMinor,
        canceladoAntesMinor: m.canceladoAntesMinor,
        cobradoMinor: m.recibidoMinor - m.devueltoMinor,
        recibidoMinor: m.recibidoMinor,
        devueltoMinor: m.devueltoMinor,
        porCobrarMinor: saldos[0]?.totalMinor ?? 0,
        porDevolverMinor: m.porDevolverMinor,
        vendidoAnteriorMinor: previo?.vendidoMinor ?? 0,
        cobradoAnteriorMinor: previo?.cobradoMinor ?? 0,
        huboVentasAntes: previo?.huboVentasAntes ?? Boolean(previo?.vendidoMinor),
        huboCobrosAntes: previo?.huboCobrosAntes ?? Boolean(previo?.cobradoMinor),
        pedidosConfirmados: m.pedidosConfirmados,
        pedidosCancelados: m.pedidosCancelados,
        pedidosNetos,
        pagosRecibidos: m.pagosRecibidos,
        ticketPromedioMinor: ticketPromedio(vendidoMinor, pedidosNetos),
        ticketPromedioAnteriorMinor: previo ? ticketPromedio(previo.vendidoMinor, previo.pedidosNetos) : null,
        formasDePago: armarFormasDePago(m.abonos, detalle.metodos ?? []),
        productos: armarProductos(productos.get(currency) ?? [], vendidoMinor),
        productosRanking: (productos.get(currency) ?? []).map(({ key, label, totalMinor, unidades }) => ({ key, label, totalMinor, unidades })),
        deudores: armarDeudores(saldos),
      };
    })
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

type FilaMovimiento = { bucket: string; currency: string; totalMinor: string | number; n?: number };
type FilaCancelacion = FilaMovimiento & { antesMinor: string | number };
type Movimientos = {
  confirmado: FilaMovimiento[];
  cancelado: FilaCancelacion[];
  recibido: (FilaMovimiento & { method?: string })[];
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
  const [confirmado, cancelado, recibido, devuelto] = await Promise.all([
    db
      .select({
        bucket: bucketExpr(sql`${pedido.confirmedAt}`, timezone, porMes),
        currency: pedido.currency,
        totalMinor: sql<string>`coalesce(sum(${pedido.totalMinor}), 0)::bigint`,
        n: sql<number>`count(*)::int`,
      })
      .from(pedido)
      .where(
        scoped(
          pedido.organizationId,
          organizationId,
          confirmadoEn(organizationId, start, end),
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
        method: pago.method,
        n: sql<number>`count(*)::int`,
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
      .groupBy(sql`1`, pedido.currency, pago.method),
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
  db?: DbPedidos
): Promise<PedidosBlockDto> {
  // Todos los desgloses deben cuadrar incluso si alguien modifica un pedido
  // mientras se lee el bloque. Una sola instantánea, sin bloquear escrituras.
  if (!db) return getDb().transaction(
    (tx) => pedidosBlock(organizationId, period, businessCurrency, tx),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  const { start, end, previousStart, previousEnd, timezone } = period;
  const porMes = period.dto.granularity === "month";
  const sinLab = visibleSinLab(organizationId);

  const [actual, anterior, deudores, canceladosSinEvento, porDevolver, productos, ajustes, porEntregar] = await Promise.all([
    movimientosDelRango(organizationId, start, end, timezone, porMes, sinLab, db),
    movimientosDelRango(organizationId, previousStart, previousEnd, timezone, porMes, sinLab, db),
    deudoresAhora(organizationId, sinLab, db),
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
    productosDelRango(organizationId, start, end, sinLab, db),
    leerAjustesDePagos(organizationId, db),
    db.select({ n: sql<number>`count(*)::int` }).from(pedido).where(
      scoped(pedido.organizationId, organizationId, inArray(pedido.status, ["confirmado", "preparando"]), sinLab),
    ),
  ]);

  const resumenSaldos = new Map(deudores.map((f) => [f.currency, f]));
  const filas: FilasPedidos = {
    confirmado: actual.confirmado.map((r) => ({ ...r, totalMinor: bigintNumber(r.totalMinor) })),
    cancelado: actual.cancelado.map((r) => ({
      ...r,
      totalMinor: bigintNumber(r.totalMinor),
      antesMinor: bigintNumber(r.antesMinor),
    })),
    recibido: actual.recibido.map((r) => ({ ...r, totalMinor: bigintNumber(r.totalMinor) })),
    devuelto: actual.devuelto.map((r) => ({ currency: r.currency, totalMinor: bigintNumber(r.totalMinor) })),
    porDevolver,
  };

  const anteriorMap = new Map<string, MovimientoAnterior>();
  const acumularAnterior = (currency: string) => {
    const acumulado = anteriorMap.get(currency) ?? { vendidoMinor: 0, cobradoMinor: 0, pedidosNetos: 0 };
    anteriorMap.set(currency, acumulado);
    return acumulado;
  };
  for (const r of anterior.confirmado) {
    const m = acumularAnterior(r.currency);
    m.vendidoMinor += bigintNumber(r.totalMinor);
    m.pedidosNetos += r.n ?? 0;
    m.huboVentasAntes = true;
  }
  for (const r of anterior.cancelado) {
    const m = acumularAnterior(r.currency);
    m.vendidoMinor -= bigintNumber(r.totalMinor);
    m.pedidosNetos -= r.n ?? 0;
    m.huboVentasAntes = true;
  }
  for (const r of anterior.recibido) {
    const m = acumularAnterior(r.currency);
    m.cobradoMinor += bigintNumber(r.totalMinor);
    m.huboCobrosAntes = true;
  }
  for (const r of anterior.devuelto) {
    const m = acumularAnterior(r.currency);
    m.cobradoMinor -= bigintNumber(r.totalMinor);
    m.huboCobrosAntes = true;
  }

  const monedas = armarPedidosPorMoneda(filas, businessCurrency, anteriorMap, { productos, deudores, metodos: ajustes.methods });
  const seriesPorMoneda = Object.fromEntries(monedas.map(({ currency }) => [currency, armarSeriePedidos(actual, currency, period)]));
  return {
    monedas,
    series: seriesPorMoneda[businessCurrency]!,
    seriesPorMoneda,
    canceladosSinEvento: canceladosSinEvento[0]?.n ?? 0,
    pedidosConSaldo: [...resumenSaldos.values()].reduce((s, f) => s + f.pedidosConSaldo, 0),
    pedidosPorEntregar: porEntregar[0]?.n ?? 0,
  };
}

/** Serie diaria (o por bucket del periodo) de una sola moneda. */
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

function confirmadoEn(organizationId: string, start: Date, end: Date) {
  return and(
    gte(pedido.confirmedAt, start),
    lt(pedido.confirmedAt, end),
    inArray(pedido.status, ["confirmado", "preparando", "entregado", "cancelado"]),
    sql`(${pedido.status} <> 'cancelado' or ${eventoCancelacionValido(organizationId)})`,
  )!;
}

function ultimosEventosValidos(db: DbPedidos, organizationId: string) {
  return db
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
}

function canceladoEn(ultimos: ReturnType<typeof ultimosEventosValidos>, start: Date, end: Date) {
  return and(
    gte(ultimos.at, start),
    lt(ultimos.at, end),
    eq(pedido.status, "cancelado"),
    isNotNull(pedido.confirmedAt),
  )!;
}

/** Pedidos hoy cancelados que estuvieron confirmados, por su ÚLTIMA cancelación válida. */
async function ultimasCancelaciones(
  db: DbPedidos,
  organizationId: string,
  start: Date,
  end: Date,
  timezone: string,
  porMes: boolean,
  sinLab: SQL
): Promise<FilaCancelacion[]> {
  const ultimos = ultimosEventosValidos(db, organizationId);
  return db
    .select({
      bucket: bucketExpr(sql`${ultimos.at}`, timezone, porMes),
      currency: pedido.currency,
      totalMinor: sql<string>`coalesce(sum(${pedido.totalMinor}), 0)::bigint`,
      antesMinor: sql<string>`coalesce(sum(${pedido.totalMinor}) filter (where ${pedido.confirmedAt} < ${start.toISOString()}::timestamp), 0)::bigint`,
      n: sql<number>`count(*)::int`,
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
        canceladoEn(ultimos, start, end),
        sinLab
      )
    )
    .groupBy(sql`1`, pedido.currency);
}

async function productosDelRango(
  organizationId: string, start: Date, end: Date, sinLab: SQL, db: DbPedidos,
): Promise<FilaProducto[]> {
  const linea = schema.customerOrderLine;
  const ultimos = ultimosEventosValidos(db, organizationId);
  const confirmado = confirmadoEn(organizationId, start, end);
  const cancelado = canceladoEn(ultimos, start, end);
  const signo = sql`((case when ${confirmado} then 1 else 0 end) - (case when ${cancelado} then 1 else 0 end))`;
  const importe = sql`sum(${signo} * (${linea.lineSubtotalMinor} - ${linea.lineDiscountMinor} + ${linea.lineTaxMinor}))`;
  const porProducto = db.select({
    currency: pedido.currency,
    key: linea.inventoryItemId,
    label: sql<string>`min(${linea.name})`.as("etiqueta"),
    totalMinor: sql<number>`${importe}`.mapWith(Number).as("importe"),
    posicion: sql<number>`row_number() over (partition by ${pedido.currency} order by ${importe} desc, ${linea.inventoryItemId} asc)`.as("ranking"),
    unidades: sql<number>`sum(${signo} * ${linea.quantity})`.mapWith(Number).as("unidades"),
    posicionUnidades: sql<number>`row_number() over (partition by ${pedido.currency} order by sum(${signo} * ${linea.quantity}) desc, ${importe} desc, ${linea.inventoryItemId} asc)`.as("ranking_unidades"),
  })
    .from(pedido)
    .innerJoin(linea, scoped(linea.organizationId, organizationId, eq(linea.orderId, pedido.id)))
    .leftJoin(ultimos, eq(ultimos.orderId, pedido.id))
    .where(scoped(pedido.organizationId, organizationId, sinLab, or(confirmado, cancelado)))
    .groupBy(pedido.currency, linea.inventoryItemId)
    .having(sql`${importe} > 0`)
    .as("por_producto");

  return db.select({
    currency: porProducto.currency, key: porProducto.key, label: porProducto.label, totalMinor: porProducto.totalMinor, unidades: porProducto.unidades,
  }).from(porProducto).where(or(lte(porProducto.posicion, MAX_RANKING), lte(porProducto.posicionUnidades, MAX_RANKING)));
}

async function deudoresAhora(organizationId: string, sinLab: SQL, db: DbPedidos) {
  const porContacto = db.select({
    currency: pedido.currency,
    contactId: pedido.contactId,
    name: schema.contact.name,
    saldoMinor: sql<number>`sum(${pedido.totalMinor} - ${sumaDeAbonos(organizationId, PEDIDO_ID)})`.mapWith(Number).as("saldo"),
    pedidos: sql<number>`count(*)`.as("pedidos"),
    ultimoPedidoAt: sql<string>`to_char(max(${pedido.createdAt}), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`.as("ultimo"),
  })
    .from(pedido)
    .leftJoin(schema.contact, condicionContactoDelPedido(organizationId))
    .where(scoped(pedido.organizationId, organizationId, pedidoConSaldo(organizationId), sinLab))
    .groupBy(pedido.currency, pedido.contactId, schema.contact.name)
    .as("por_contacto");

  const porDivisa = sql`partition by ${porContacto.currency}`;
  const clasificados = db.select({
    currency: porContacto.currency,
    contactId: porContacto.contactId,
    name: porContacto.name,
    saldoMinor: porContacto.saldoMinor,
    ultimoPedidoAt: porContacto.ultimoPedidoAt,
    totalMinor: sql<number>`sum(${porContacto.saldoMinor}) over (${porDivisa})`.mapWith(Number).as("total"),
    totalClientes: sql<number>`count(${porContacto.contactId}) over (${porDivisa})`.mapWith(Number).as("clientes"),
    pedidosConSaldo: sql<number>`sum(${porContacto.pedidos}) over (${porDivisa})`.mapWith(Number).as("con_saldo"),
    posicion: sql<number>`row_number() over (${porDivisa} order by (${porContacto.contactId} is null), ${porContacto.saldoMinor} desc, ${porContacto.contactId} asc)`.as("ranking"),
  }).from(porContacto).as("clasificados");

  return db.select({
    currency: clasificados.currency,
    contactId: clasificados.contactId,
    name: clasificados.name,
    saldoMinor: clasificados.saldoMinor,
    ultimoPedidoAt: clasificados.ultimoPedidoAt,
    totalMinor: clasificados.totalMinor,
    totalClientes: clasificados.totalClientes,
    pedidosConSaldo: clasificados.pedidosConSaldo,
  }).from(clasificados).where(lte(clasificados.posicion, MAX_DEUDORES))
    .orderBy(asc(clasificados.currency), asc(clasificados.posicion));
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
