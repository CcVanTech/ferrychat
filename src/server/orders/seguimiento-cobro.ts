import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { resumenDeCobro } from "@/lib/cobro";
import { seguimientoCobroElegible, seguimientoCobroSchema } from "@/lib/seguimiento-cobro";
import { totalAbonado } from "./pagos";

/**
 * 095 — Única puerta que escribe `customer_order.payment_follow_up_date`.
 *
 * Toma el mismo bloqueo del pedido que `registrarAbono`/`anularAbono`
 * (`FOR NO KEY UPDATE`) y lee lo abonado con `totalAbonado` antes de decidir,
 * para no fijar (ni quitar) el seguimiento sobre un pedido que acaba de
 * pagarse, cancelarse o quedarse sin saldo. No inserta eventos del hilo: la
 * fecha es metadato operativo, no un mensaje ni una notificación.
 */

type ResultadoSeguimientoCobro =
  | { ok: true; orderId: string; paymentFollowUpDate: string | null; changed: boolean }
  | { ok: false; reason: "not_found" | "no_elegible" | "fecha_invalida" };

const { customerOrder: pedido } = schema;

export async function fijarSeguimientoCobro(input: {
  organizationId: string;
  orderId: string;
  paymentFollowUpDate: string | null;
}): Promise<ResultadoSeguimientoCobro> {
  const parsed = seguimientoCobroSchema.safeParse({ paymentFollowUpDate: input.paymentFollowUpDate });
  if (!parsed.success) return { ok: false, reason: "fecha_invalida" };
  const fecha = parsed.data.paymentFollowUpDate;
  const { organizationId, orderId } = input;
  return getDb().transaction(async (tx) => {
    const [actual] = await tx.select({
      id: pedido.id,
      status: pedido.status,
      totalMinor: pedido.totalMinor,
      paymentFollowUpDate: pedido.paymentFollowUpDate,
    }).from(pedido).where(scoped(
      pedido.organizationId, organizationId, eq(pedido.id, orderId)
    )).limit(1).for("no key update");
    if (!actual) return { ok: false, reason: "not_found" } as const;
    const pagado = await totalAbonado(tx, organizationId, orderId);
    const cobro = resumenDeCobro(actual.totalMinor, [{ amountMinor: pagado }]);
    if (!seguimientoCobroElegible(actual.status, cobro)) return { ok: false, reason: "no_elegible" } as const;
    if (actual.paymentFollowUpDate === fecha) {
      return { ok: true, orderId, paymentFollowUpDate: fecha, changed: false } as const;
    }
    await tx.update(pedido).set({
      paymentFollowUpDate: fecha,
      updatedAt: new Date(),
    }).where(scoped(pedido.organizationId, organizationId, eq(pedido.id, orderId)));
    return { ok: true, orderId, paymentFollowUpDate: fecha, changed: true } as const;
  }, { isolationLevel: "read committed" });
}
