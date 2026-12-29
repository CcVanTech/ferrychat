import { and, asc, desc, eq, sql } from "drizzle-orm";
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
  const [pedido] = await db
    .select({ conversationId: schema.conversation.id })
    .from(schema.customerOrder)
    .innerJoin(schema.conversation, and(
      eq(schema.conversation.id, schema.customerOrder.conversationId),
      eq(schema.conversation.organizationId, organizationId),
      eq(schema.conversation.contactId, schema.customerOrder.contactId),
      eq(schema.conversation.isTest, false),
    ))
    .where(scoped(schema.customerOrder.organizationId, organizationId, eq(schema.customerOrder.id, orderId)))
    .limit(1);
  if (!pedido) return null;

  // La hora se compara dentro de SQL: un `Date` perdería los microsegundos.
  const creado = sql`(select ${schema.customerOrder.createdAt} from ${schema.customerOrder} where ${schema.customerOrder.id} = ${orderId} and ${schema.customerOrder.organizationId} = ${organizationId})`;
  const delHilo = (extra: ReturnType<typeof sql>) => scoped(
    schema.message.organizationId, organizationId,
    eq(schema.message.conversationId, pedido.conversationId), extra,
  );
  let [ancla] = await db.select({ id: schema.message.id }).from(schema.message)
    .where(delHilo(sql`${schema.message.createdAt} <= ${creado}`))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id)).limit(1);
  ancla ??= (await db.select({ id: schema.message.id }).from(schema.message)
    .where(delHilo(sql`${schema.message.createdAt} > ${creado}`))
    .orderBy(asc(schema.message.createdAt), asc(schema.message.id)).limit(1))[0];

  return { conversationId: pedido.conversationId, messageId: ancla?.id ?? null };
}
