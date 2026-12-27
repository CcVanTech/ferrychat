import { conConstancia, type Constancia } from "@/server/actividad/constancia";
import { and, desc, eq, inArray, isNull, lt, or, sql, type SQLWrapper } from "drizzle-orm";
import type { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { admiteCobro, ESTADOS_CON_COBRO, TOLERANCIA_RELOJ_MS, puedeAnularAbono, resumenDeCobro, type AbonoDto, type registrarAbonoSchema } from "@/lib/cobro";
import { puedeAnularAbonoConDevoluciones } from "@/lib/devoluciones";
import { pagosSchema, type AjustesDePagos } from "@/lib/negocio-ajustes";
import { folioPedido } from "@/lib/eventos-hilo";
import { condicionContactoDelPedido, pedidoLegibleComercial } from "./historial-comercial";

const { customerOrder: pedido, orderPayment: pago, businessSetting: ajustes, contact } = schema;
type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Lector = ReturnType<typeof getDb> | Transaccion;
type Accion = { organizationId: string; orderId: string; actorUserId: string };
type FilaAbono = typeof pago.$inferSelect;

function abonoDto(row: FilaAbono): AbonoDto {
  return {
    id: row.id, amountMinor: row.amountMinor, method: row.method, reference: row.reference,
    paidAt: row.paidAt.toISOString(), voidedAt: row.voidedAt?.toISOString() ?? null, voidReason: row.voidReason,
  };
}

export async function leerAjustesDePagos(organizationId: string, db: Lector = getDb()) {
  const [fila] = await db.select({ payments: ajustes.payments }).from(ajustes)
    .where(scoped(ajustes.organizationId, organizationId));
  // Una fila antigua o dañada no debe dar 500 en cada detalle de pedido: vuelve al valor por defecto.
  const leido = pagosSchema.safeParse(fila?.payments ?? {});
  return leido.success ? leido.data : pagosSchema.parse({});
}

export async function guardarAjustesDePagos(organizationId: string, payments: AjustesDePagos,
  que?: Constancia
) {
  await conConstancia(que, async (tx) => {
    await tx.insert(ajustes).values({ organizationId, payments }).onConflictDoUpdate({
      target: ajustes.organizationId, set: { payments, updatedAt: new Date() },
      setWhere: scoped(ajustes.organizationId, organizationId),
    });
  });
  return payments;
}

/** Suma exacta en Postgres; el total del pedido está acotado a enteros seguros. */
export function sumaDeAbonos(organizationId: string, orderId: SQLWrapper) {
  return sql<number>`(select coalesce(sum(${pago.amountMinor}), 0) from ${pago} where ${
    scoped(pago.organizationId, organizationId, sql`${pago.orderId} = ${orderId}`, isNull(pago.voidedAt))
  })`.mapWith(Number);
}

export function pedidoConSaldo(organizationId: string) {
  return and(inArray(pedido.status, [...ESTADOS_CON_COBRO]),
    sql`${pedido.totalMinor} > ${sumaDeAbonos(organizationId, pedido.id)}`);
}

/** Tope de la lista de saldos: más allá se avisa con `hasMore` en vez de crecer sin límite. */
export const TOPE_SALDOS_PENDIENTES = 200;

type CursorSaldos = { createdAt: string; id: string };

/** El cursor es opaco para el cliente: el `createdAt` (microsegundos) y el id del último saldo entregado. */
export function leerCursorDeSaldos(token: string): CursorSaldos | null {
  try {
    const d = JSON.parse(Buffer.from(token, "base64url").toString()) as CursorSaldos;
    if (typeof d.createdAt !== "string" || typeof d.id !== "string" || !d.id ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(?:\d{3})?Z$/.test(d.createdAt) ||
        Number.isNaN(Date.parse(d.createdAt))) return null;
    // Fecha civil y hora reales (sin 30 de febrero ni hora 24): se compara el roundtrip de los
    // segundos y se deja el texto original, con sus microsegundos, para el cast de Postgres.
    const segundos = d.createdAt.slice(0, 19);
    if (new Date(`${segundos}Z`).toISOString().slice(0, 19) !== segundos) return null;
    return d;
  } catch { return null; }
}

/**
 * `cursor` (el `nextCursor` de la respuesta anterior) pide la página siguiente: así quien vea
 * `hasMore` puede llegar a todos los saldos de un contacto. `tope` solo se cambia en pruebas.
 */
export async function saldosPendientes(
  organizationId: string, contactId?: string, soloConteo = false,
  { cursor, tope = TOPE_SALDOS_PENDIENTES }: { cursor?: CursorSaldos; tope?: number } = {},
) {
  const filtro = scoped(pedido.organizationId, organizationId, pedidoConSaldo(organizationId),
    contactId ? eq(pedido.contactId, contactId) : undefined,
    cursor ? or(sql`${pedido.createdAt} < ${cursor.createdAt}::timestamp`,
      and(sql`${pedido.createdAt} = ${cursor.createdAt}::timestamp`, lt(pedido.id, cursor.id))) : undefined);
  if (soloConteo) {
    const [fila] = await getDb().select({ count: sql`count(*)`.mapWith(Number) }).from(pedido)
      .leftJoin(contact, condicionContactoDelPedido(organizationId))
      .where(scoped(pedido.organizationId, organizationId, pedidoLegibleComercial(), filtro));
    return { count: fila?.count ?? 0, orders: [] };
  }
  const filas = await getDb().select({
    id: pedido.id, contactId: pedido.contactId, contactName: contact.name,
    totalMinor: pedido.totalMinor, currency: pedido.currency, pagadoMinor: sumaDeAbonos(organizationId, pedido.id),
    cursorFecha: sql<string>`to_char(${pedido.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
  }).from(pedido)
    .leftJoin(contact, condicionContactoDelPedido(organizationId))
    .where(scoped(pedido.organizationId, organizationId, pedidoLegibleComercial(), filtro))
    .orderBy(desc(pedido.createdAt), desc(pedido.id)).limit(tope + 1);
  const hasMore = filas.length > tope;
  const pagina = filas.slice(0, tope);
  const ultima = pagina.at(-1);
  const orders = pagina.map(({ totalMinor, pagadoMinor, cursorFecha: _c, ...fila }) => ({
    ...fila, folio: folioPedido(fila.id), saldoMinor: resumenDeCobro(totalMinor, [{ amountMinor: pagadoMinor }]).saldoMinor,
  }));
  const nextCursor = hasMore && ultima
    ? Buffer.from(JSON.stringify({ createdAt: ultima.cursorFecha, id: ultima.id })).toString("base64url") : undefined;
  return { count: orders.length, orders, hasMore, ...(nextCursor ? { nextCursor } : {}) };
}

export async function abonosDelPedido(organizationId: string, orderId: string, db: Lector = getDb()) {
  const filas = await db.select().from(pago).where(scoped(pago.organizationId, organizationId, eq(pago.orderId, orderId)))
    .orderBy(desc(pago.paidAt), desc(pago.id));
  return filas.map(abonoDto);
}

export async function totalAbonado(tx: Transaccion, organizationId: string, orderId: string) {
  const [fila] = await tx.select({ total: sql`coalesce(sum(${pago.amountMinor}), 0)`.mapWith(Number) })
    .from(pago).where(scoped(pago.organizationId, organizationId, eq(pago.orderId, orderId), isNull(pago.voidedAt)));
  return fila?.total ?? 0;
}

function bloquearPedido(tx: Transaccion, { organizationId, orderId }: Accion) {
  return tx.select({ status: pedido.status, totalMinor: pedido.totalMinor, createdAt: pedido.createdAt }).from(pedido)
    .where(scoped(pedido.organizationId, organizationId, eq(pedido.id, orderId))).for("no key update");
}

async function existeTablaDevoluciones(tx: Transaccion): Promise<boolean> {
  const filas = await tx.execute(sql`select to_regclass('public.order_refund') is not null as existe`);
  const fila = (filas as unknown as Array<{ existe?: boolean | string }>)[0];
  return fila?.existe === true || fila?.existe === "t";
}

async function registrarEvento(tx: Transaccion, input: Accion, kind: "abono_registrado" | "abono_anulado") {
  await tx.insert(schema.orderChangeEvent).values({
    id: newId("orderChangeEvent"), organizationId: input.organizationId, orderId: input.orderId,
    actorUserId: input.actorUserId, kind, occurredAt: sql`clock_timestamp()`,
  });
}

// READ COMMITTED: tras esperar el bloqueo, la consulta de abonos ve al escritor anterior.
export async function registrarAbono(input: Accion & z.output<typeof registrarAbonoSchema>) {
  const { organizationId, orderId, idempotencyKey, amountMinor, method, reference, paidAt, actorUserId } = input;
  return getDb().transaction(async (tx) => {
    const [actual] = await bloquearPedido(tx, input);
    if (!actual) return { ok: false, reason: "not_found" } as const;
    // La repetición devuelve el original aun si cambió el estado, el método o se anuló;
    // pero solo si pide lo mismo: otra cifra con la misma clave es un descuido del cliente.
    if (idempotencyKey) {
      const [previo] = await tx.select().from(pago).where(scoped(pago.organizationId, organizationId,
        eq(pago.orderId, orderId), eq(pago.idempotencyKey, idempotencyKey)));
      if (previo) {
        const mismoPedido = previo.amountMinor === amountMinor && previo.method === method
          && (previo.reference ?? null) === ((reference ?? "") || null);
        return mismoPedido
          ? { ok: true, payment: abonoDto(previo), created: false } as const
          : { ok: false, reason: "clave_reutilizada" } as const;
      }
    }
    if (!admiteCobro(actual.status)) return { ok: false, reason: "estado_sin_cobro" } as const;
    const { methods } = await leerAjustesDePagos(organizationId, tx);
    if (!methods.some((m) => m.key === method && m.active)) return { ok: false, reason: "metodo_inactivo" } as const;
    // Con la misma tolerancia que la fecha futura: el reloj de la base y el de la app no coinciden al milisegundo.
    if (paidAt && paidAt.getTime() < actual.createdAt.getTime() - TOLERANCIA_RELOJ_MS) return { ok: false, reason: "fecha_invalida" } as const;
    const pagado = await totalAbonado(tx, organizationId, orderId);
    const { saldoMinor } = resumenDeCobro(actual.totalMinor, [{ amountMinor: pagado }]);
    if (amountMinor > saldoMinor) return { ok: false, reason: "supera_saldo" } as const;
    const [nuevo] = await tx.insert(pago).values({
      id: newId("orderPayment"), organizationId, orderId, amountMinor, method, reference: reference || null,
      idempotencyKey, paidAt: paidAt ?? new Date(), createdByUserId: actorUserId,
    }).returning();
    if (!nuevo) throw new Error("No se insertó el abono");
    await registrarEvento(tx, input, "abono_registrado");
    return { ok: true, payment: abonoDto(nuevo), created: true } as const;
  }, { isolationLevel: "read committed" });
}

export async function anularAbono(input: Accion & { paymentId: string; reason: string; role: string; autorizado?: boolean }) {
  // PROVISIONAL PROV-02
  if (!(input.autorizado ?? puedeAnularAbono(input.role))) return { ok: false, reason: "forbidden" } as const;
  const { organizationId, orderId, paymentId, reason, actorUserId } = input;
  return getDb().transaction(async (tx) => {
    if (!(await bloquearPedido(tx, input)).length) return { ok: false, reason: "not_found" } as const;
    const filtro = scoped(pago.organizationId, organizationId, eq(pago.orderId, orderId), eq(pago.id, paymentId));
    const [actual] = await tx.select({ voidedAt: pago.voidedAt, amountMinor: pago.amountMinor }).from(pago).where(filtro);
    if (!actual) return { ok: false, reason: "not_found" } as const;
    if (actual.voidedAt) return { ok: false, reason: "abono_anulado" } as const;
    // 109 — una devolución activa no puede quedar por encima de los abonos activos restantes.
    // Si la migración 0048 aún no está aplicada (demo con BD anterior), se omite la guarda.
    if (await existeTablaDevoluciones(tx)) {
      const abonado = await totalAbonado(tx, organizationId, orderId);
      const [devuelto] = await tx.select({ total: sql`coalesce(sum(${schema.orderRefund.amountMinor}), 0)`.mapWith(Number) })
        .from(schema.orderRefund).where(scoped(
          schema.orderRefund.organizationId, organizationId,
          eq(schema.orderRefund.orderId, orderId),
          isNull(schema.orderRefund.voidedAt),
        ));
      const guarda = puedeAnularAbonoConDevoluciones({
        abonos: [{ amountMinor: abonado }],
        abonoAmountMinor: actual.amountMinor,
        devoluciones: [{ amountMinor: devuelto?.total ?? 0 }],
      });
      if (!guarda.ok) return { ok: false, reason: guarda.reason } as const;
    }
    const [anulado] = await tx.update(pago).set({
      voidedAt: sql`clock_timestamp()`, voidedByUserId: actorUserId, voidReason: reason,
    }).where(and(filtro, isNull(pago.voidedAt))).returning();
    if (!anulado) return { ok: false, reason: "abono_anulado" } as const;
    await registrarEvento(tx, input, "abono_anulado");
    return { ok: true, payment: abonoDto(anulado) } as const;
  }, { isolationLevel: "read committed" });
}
