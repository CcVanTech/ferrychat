import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { rechazoDeAbono, resumenDeCobro, type MetodoCobro, type RechazoAbono } from "@/lib/cobro";

/** Abonos de un pedido (los anulados incluidos, marcados), del más viejo al más nuevo. */
export async function abonosDePedido(organizationId: string, orderId: string) {
  return getDb().select({
    id: schema.orderPayment.id,
    amountMinor: schema.orderPayment.amountMinor,
    method: schema.orderPayment.method,
    reference: schema.orderPayment.reference,
    paidAt: schema.orderPayment.paidAt,
    voidedAt: schema.orderPayment.voidedAt,
  }).from(schema.orderPayment).where(scoped(
    schema.orderPayment.organizationId, organizationId,
    eq(schema.orderPayment.orderId, orderId)
  )).orderBy(asc(schema.orderPayment.paidAt), asc(schema.orderPayment.id));
}

export type ResultadoCobro = { ok: true; orderId: string } | { ok: false; reason: RechazoAbono | "not_found" };

/**
 * Registra un abono. El pedido se bloquea mientras se suma, así dos abonos a la
 * vez no pueden pasarse del saldo.
 */
export async function registrarAbono(input: {
  organizationId: string;
  orderId: string;
  actorUserId: string;
  amountMinor: number;
  method: MetodoCobro;
  reference: string | null;
}): Promise<ResultadoCobro> {
  return getDb().transaction(async (tx) => {
    const [order] = await tx.select().from(schema.customerOrder).where(scoped(
      schema.customerOrder.organizationId, input.organizationId,
      eq(schema.customerOrder.id, input.orderId)
    )).limit(1).for("update");
    if (!order) return { ok: false, reason: "not_found" };
    const previos = await tx.select({
      amountMinor: schema.orderPayment.amountMinor, voidedAt: schema.orderPayment.voidedAt,
    }).from(schema.orderPayment).where(scoped(
      schema.orderPayment.organizationId, input.organizationId,
      eq(schema.orderPayment.orderId, order.id)
    ));
    const rechazo = rechazoDeAbono(order.status, resumenDeCobro(order.totalMinor, previos), input.amountMinor);
    if (rechazo) return { ok: false, reason: rechazo };
    await tx.insert(schema.orderPayment).values({
      id: newId("orderPayment"),
      organizationId: input.organizationId,
      orderId: order.id,
      amountMinor: input.amountMinor,
      method: input.method,
      reference: input.reference,
      actorUserId: input.actorUserId,
    });
    return { ok: true, orderId: order.id };
  });
}

/** Anula un abono (no lo borra). Anular dos veces no cambia nada. */
export async function anularAbono(input: {
  organizationId: string;
  orderId: string;
  paymentId: string;
  actorUserId: string;
}): Promise<ResultadoCobro> {
  const [pago] = await getDb().select({ id: schema.orderPayment.id, voidedAt: schema.orderPayment.voidedAt })
    .from(schema.orderPayment).where(scoped(
      schema.orderPayment.organizationId, input.organizationId,
      eq(schema.orderPayment.orderId, input.orderId), eq(schema.orderPayment.id, input.paymentId)
    )).limit(1);
  if (!pago) return { ok: false, reason: "not_found" };
  if (!pago.voidedAt) {
    await getDb().update(schema.orderPayment)
      .set({ voidedAt: new Date(), voidedByUserId: input.actorUserId })
      .where(scoped(
        schema.orderPayment.organizationId, input.organizationId,
        and(eq(schema.orderPayment.id, pago.id))
      ));
  }
  return { ok: true, orderId: input.orderId };
}
