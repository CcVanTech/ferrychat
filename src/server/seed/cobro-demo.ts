import { resumenDeCobro } from "@/lib/cobro";
import { validarAltaDevolucion } from "@/lib/devoluciones";
import { schema, type Ejecutor } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { registrarAuditoria } from "@/server/permisos/auditoria";
import type { DemoPedido } from "./demos/tipos";

type Tx = Parameters<Parameters<Ejecutor["transaction"]>[0]>[0];
type Accion = { organizationId: string; orderId: string; actorUserId: string };
type Abono = typeof schema.orderPayment.$inferInsert;
const MINUTO = 60_000;
export const DEVOLUCION_DEMO = "seed:ferreteria-ec:devolucion";

function evento(accion: Accion, kind: "abono_registrado" | "abono_anulado" | "devolucion_registrada", occurredAt: Date) {
  return { ...accion, id: newId("orderChangeEvent"), kind, occurredAt };
}

/**
 * Fixture histórico, no una puerta de cobro: solo lo llama la siembra atómica
 * de pedidos nuevos. Inserta el estado final y los mismos eventos de los servicios.
 */
export async function sembrarAbonos(
  db: Ejecutor, accion: Accion, pedido: DemoPedido, desde: Date, totalMinor: number,
): Promise<Abono[]> {
  if (!pedido.abonos?.length) return [];
  // Los cancelados reciben sus abonos ANTES de llegar al estado final.
  if (pedido.status === "borrador") throw new Error("El pedido demo no admite abonos");
  const filas: Abono[] = [];
  const eventos: Array<ReturnType<typeof evento>> = [];
  for (const [i, abono] of pedido.abonos.entries()) {
    const at = new Date(desde.getTime() + i * 2 * MINUTO);
    const { saldoMinor } = resumenDeCobro(totalMinor, filas);
    const amountMinor = abono.monto === "saldo" ? saldoMinor : abono.monto;
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > saldoMinor) {
      throw new Error(`Abono demo inválido en ${pedido.phone}`);
    }
    const voidedAt = abono.motivoAnulacion ? new Date(at.getTime() + MINUTO) : null;
    filas.push({
      id: newId("orderPayment"), organizationId: accion.organizationId, orderId: accion.orderId,
      amountMinor, method: abono.metodo, reference: abono.referencia, idempotencyKey: `seed:abono:${i}`,
      paidAt: at, createdByUserId: accion.actorUserId, createdAt: at,
      voidedAt, voidedByUserId: voidedAt ? accion.actorUserId : null, voidReason: abono.motivoAnulacion,
    });
    eventos.push(evento(accion, "abono_registrado", at));
    if (voidedAt) eventos.push(evento(accion, "abono_anulado", voidedAt));
  }
  await db.insert(schema.orderPayment).values(filas);
  await db.insert(schema.orderChangeEvent).values(eventos);
  return filas;
}

export async function sembrarDevolucion(
  tx: Tx, accion: Accion, pedido: DemoPedido, abonos: Abono[], at: Date,
): Promise<void> {
  if (!pedido.devolucion) return;
  const { monto, motivo } = pedido.devolucion;
  const guarda = validarAltaDevolucion({
    estadoPedido: pedido.status, abonos, devoluciones: [], amountMinor: monto,
  });
  if (!guarda.ok) throw new Error(`Devolución demo ${pedido.phone}: ${guarda.reason}`);
  await tx.insert(schema.orderRefund).values({
    ...accion, id: newId("orderRefund"), amountMinor: monto, method: "transferencia",
    reason: motivo, paidAt: at, createdAt: at, idempotencyKey: DEVOLUCION_DEMO,
  });
  await tx.insert(schema.orderChangeEvent).values(evento(accion, "devolucion_registrada", at));
  await registrarAuditoria(tx, {
    organizationId: accion.organizationId, actor: { tipo: "sesion", id: accion.actorUserId },
    accion: "devolucion.registrar", resultado: "permitido", objetivoTipo: "pedido", objetivoId: accion.orderId,
  });
}
