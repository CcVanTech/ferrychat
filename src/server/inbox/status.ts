import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { describeSendError } from "@/lib/meta/send-errors";
import { publish } from "@/server/events/bus";
import type { WebhookStatus } from "@/server/inbox/webhook";

/** Orden monotónico de estados: nunca degradar (un delivered tardío no pisa read). */
const STATUS_RANK: Record<string, number> = {
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

type MessageStatus = "pending" | "sent" | "delivered" | "read" | "failed";

export function isUpgrade(current: string, next: string): boolean {
  if (next === "failed") return current !== "failed";
  const c = STATUS_RANK[current];
  const n = STATUS_RANK[next];
  if (c === undefined || n === undefined) return false;
  return n > c;
}

const ESTADOS: MessageStatus[] = ["pending", "sent", "delivered", "read", "failed"];

/**
 * El mensaje de un acuse todavía no está (Meta lo mandó antes de que se
 * guardara, o no es del CRM). El barrido reintenta el evento pocas veces.
 */
export class AcuseSinMensaje extends Error {
  override name = "AcuseSinMensaje";
}

/** `false` si no hay ningún mensaje con ese id. */
export async function applyStatusUpdate(
  organizationId: string,
  status: WebhookStatus
): Promise<boolean> {
  const next = status.status;
  if (!(next in STATUS_RANK) && next !== "failed") return true; // estado desconocido

  const db = getDb();
  const rows = await db
    .select({
      id: schema.message.id,
      conversationId: schema.message.conversationId,
      status: schema.message.status,
    })
    .from(schema.message)
    .where(
      and(
        eq(schema.message.organizationId, organizationId),
        eq(schema.message.waMessageId, status.id)
      )
    )
    .limit(1);
  const msg = rows[0];
  if (!msg) return false;
  if (!isUpgrade(msg.status, next)) return true;

  const failure = status.errors?.[0];
  const error =
    next === "failed"
      ? describeSendError(failure?.code, failure?.message ?? failure?.title)
      : null;

  // La condición va en el propio UPDATE: dos acuses a la vez leen el mismo
  // estado, y el más viejo no puede pisar al nuevo.
  const escritas = await db
    .update(schema.message)
    .set({ status: next as MessageStatus, error })
    .where(
      and(
        eq(schema.message.id, msg.id),
        inArray(schema.message.status, ESTADOS.filter((s) => isUpgrade(s, next)))
      )
    )
    .returning({ id: schema.message.id });
  if (escritas.length === 0) return true;

  publish(organizationId, {
    type: "message.status",
    data: {
      conversationId: msg.conversationId,
      messageId: msg.id,
      status: next,
      // Sin esto el operador ve el triángulo de fallo pero nunca el motivo.
      error,
    },
  });
  return true;
}
