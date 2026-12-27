import { and, eq, lt } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export const RETENCION_DE_CLAVES_MS = 7 * 24 * 3_600_000;

/** Pasada una semana nadie reintenta ese envío: la clave ya no protege nada. */
export async function purgarEnvios(ahora: Date = new Date()): Promise<void> {
  await getDb()
    .delete(schema.sendRequest)
    .where(lt(schema.sendRequest.createdAt, new Date(ahora.getTime() - RETENCION_DE_CLAVES_MS)));
}

/**
 * Un envío con clave de cliente llama a la plataforma UNA sola vez.
 *
 * - Repetir una clave ya enviada devuelve el mismo mensaje.
 * - Repetir una que quedó en el aire (sin respuesta, o sin poder guardar) no
 *   reenvía: lanza `incierto`.
 * - Un fallo confirmado libera la clave para reintentar.
 */
export async function conEnvioUnico(
  envio: { organizationId: string; conversationId: string; clientKey?: string },
  enviar: () => Promise<{ messageId: string }>,
  incierto: {
    crear: (messageId: string | null) => Error;
    es: (err: unknown) => { messageId: string | null } | null;
  }
): Promise<{ messageId: string }> {
  const { organizationId, conversationId, clientKey } = envio;
  if (!clientKey) return enviar();

  const db = getDb();
  const t = schema.sendRequest;
  const esEste = and(
    eq(t.organizationId, organizationId),
    eq(t.conversationId, conversationId),
    eq(t.clientKey, clientKey)
  );
  // La conversación debe ser de la organización antes de anotar nada.
  const [conversacion] = await db
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  if (!conversacion) return enviar();

  const nueva = await db
    .insert(t)
    .values({ organizationId, conversationId, clientKey, status: "enviando" })
    .onConflictDoNothing()
    .returning({ clientKey: t.clientKey });
  if (nueva.length === 0) {
    const [previa] = await db
      .select({ status: t.status, messageId: t.messageId })
      .from(t)
      .where(esEste)
      .limit(1);
    if (previa?.status === "enviado" && previa.messageId) {
      return { messageId: previa.messageId };
    }
    throw incierto.crear(previa?.messageId ?? null);
  }

  try {
    const resultado = await enviar();
    // Si esto falla, la fila queda `enviando`: una repetición dirá «incierto».
    await db
      .update(t)
      .set({ status: "enviado", messageId: resultado.messageId })
      .where(esEste)
      .catch(() => {});
    return resultado;
  } catch (err) {
    const dudoso = incierto.es(err);
    await (dudoso
      ? db.update(t).set({ status: "incierto", messageId: dudoso.messageId }).where(esEste)
      : db.delete(t).where(esEste)
    ).catch(() => {});
    throw err;
  }
}
