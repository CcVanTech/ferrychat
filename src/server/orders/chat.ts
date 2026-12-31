import { asc, desc, eq, gt, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

export type ChatDelPedido = {
  conversationId: string;
  /** Último mensaje en o antes de crear el pedido; si no hay, el primero posterior. */
  messageId: string | null;
};

/**
 * 135 — En qué punto de qué chat nació un pedido. `null` si no hay chat al que
 * ir: pedido ajeno o inexistente, sin conversación, de prueba, o ligado a una
 * conversación de otro contacto.
 */
export async function chatDelPedido(organizationId: string, orderId: string): Promise<ChatDelPedido | null> {
  const db = getDb();
  const { customerOrder, conversation, message } = schema;
  const ancla = (posterior: boolean) => db.select({ id: message.id }).from(message)
    .where(scoped(
      message.organizationId, organizationId, eq(message.conversationId, conversation.id),
      posterior ? gt(message.createdAt, customerOrder.createdAt) : lte(message.createdAt, customerOrder.createdAt),
    ))
    .orderBy(...(posterior
      ? [asc(message.createdAt), asc(message.id)]
      : [desc(message.createdAt), desc(message.id)]))
    .limit(1);

  // Una sola instantánea y comparación en SQL: ni carreras entre consultas ni
  // truncamiento de los microsegundos al convertir la hora a `Date`.
  const [pedido] = await db
    .select({
      conversationId: conversation.id,
      messageId: sql<string | null>`coalesce((${ancla(false)}), (${ancla(true)}))`,
    })
    .from(customerOrder)
    .innerJoin(conversation, scoped(
      conversation.organizationId, organizationId,
      eq(conversation.id, customerOrder.conversationId),
      eq(conversation.contactId, customerOrder.contactId),
      eq(conversation.isTest, false),
    ))
    .where(scoped(customerOrder.organizationId, organizationId, eq(customerOrder.id, orderId)))
    .limit(1);

  return pedido ?? null;
}
