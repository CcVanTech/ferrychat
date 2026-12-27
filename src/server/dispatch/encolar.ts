import { log } from "@/lib/log-seguro";
import { and, eq } from "drizzle-orm";
import { getDb, schema, type Ejecutor } from "@/lib/db";
import { encolarDespacho, ventanaCoalesceMs, ventanaLargaMs } from "@/server/dispatch/outbox";
import { ventanaParaMensaje } from "@/server/dispatch/ventana";
import { mostrarEscribiendo } from "@/server/whatsapp/escribiendo";
import { iniciarWorker, programarTanda } from "@/server/dispatch/worker";
import { moduloAgenteActivado } from "@/server/agent/estado";

/**
 * 021 — El enganche de la ingesta: un mensaje entrante real ya está en la
 * bandeja y hay un cerebro configurado, así que su turno se ENCOLA.
 *
 * 036 — Desde que el CRM no trae agente, este es el único camino por el que
 * alguien contesta, y el interruptor de la pantalla Agente
 * (`agent_profile.enabled`) decide si se toma: apagado, la conversación
 * queda en la bandeja para una persona.
 *
 * Suelta, nunca lanza: lo que no se encoló sigue en la bandeja.
 *
 * 047 — La ingesta la llama con `enIngesta`: el turno se encola en la misma
 * transacción que el mensaje y un fallo SÍ se propaga, para que el evento del
 * webhook se reintente entero. Separados, un corte entre ambos dejaba el
 * mensaje guardado y sin turno para siempre. La red (el «escribiendo…» y el
 * worker) queda para después del commit.
 */
export async function despacharAlCerebro(
  conversationId: string,
  organizationId: string,
  messageId: string,
  enIngesta?: {
    db: Ejecutor;
    /** Leído antes de abrir la transacción. */
    moduloActivo: boolean;
    trasCommit: (efecto: () => void) => void;
  }
): Promise<void> {
  try {
    // 2.2 — Con el módulo de agente de IA no activado no se encola nada: la
    // recepción y la atención manual siguen, el cerebro no recibe turnos.
    const activo = enIngesta
      ? enIngesta.moduloActivo
      : await moduloAgenteActivado(organizationId);
    if (!activo) return;
    const db = enIngesta?.db ?? getDb();
    const [conv] = await db
      .select({
        aiEnabled: schema.conversation.aiEnabled,
        handoffAt: schema.conversation.handoffAt,
        isTest: schema.conversation.isTest,
        channel: schema.conversation.channel,
      })
      .from(schema.conversation)
      .where(
        and(
          eq(schema.conversation.id, conversationId),
          eq(schema.conversation.organizationId, organizationId)
        )
      )
      .limit(1);
    if (!conv) return;

    // Pausada por una persona o traspasada por el agente: no se despacha. Es
    // la misma bandera que respeta `/api/bot/messages`, y aquí la respeta
    // cualquier cerebro sin tener que acordarse. El Laboratorio no pasa por la
    // ingesta, pero una conversación de prueba no sale del CRM por ningún
    // camino.
    if (!conv.aiEnabled || conv.handoffAt || conv.isTest) return;

    const [perfil] = await db
      .select({ enabled: schema.agentProfile.enabled })
      .from(schema.agentProfile)
      .where(eq(schema.agentProfile.organizationId, organizationId))
      .limit(1);
    if (!perfil?.enabled) return;

    // 025 — El despacho anota qué entrante lo provoca: es lo que le debe al
    // cerebro, aunque después la conversación tenga una respuesta.
    // 078 — La espera la decide este mensaje: si deja la ráfaga abierta
    // («Hola», «Ok», el texto del anuncio, una foto) se espera más.
    const [msg] = await db
      .select({ type: schema.message.type, text: schema.message.text })
      .from(schema.message)
      .where(
        and(
          eq(schema.message.organizationId, organizationId),
          eq(schema.message.id, messageId)
        )
      )
      .limit(1);
    const { notBefore } = await encolarDespacho({
      organizationId,
      conversationId,
      messageIds: [messageId],
      ventanaMs: ventanaParaMensaje(msg ?? null, ventanaCoalesceMs(), ventanaLargaMs()),
      ...(enIngesta ? { db: enIngesta.db } : {}),
    });
    const despertar = () => {
      // Y el cliente ve «escribiendo…» desde ya: la espera no parece silencio.
      // Best-effort y sin esperar: el turno no depende de esto.
      void mostrarEscribiendo(organizationId, { id: conversationId, ...conv });
      iniciarWorker();
      // Que despierte justo cuando la ventana venza, no en su siguiente barrido.
      programarTanda(notBefore);
    };
    if (enIngesta) enIngesta.trasCommit(despertar);
    else despertar();
  } catch (err) {
    if (enIngesta) throw err;
    log.error("despacho", "no se pudo encolar el turno", undefined, err);
  }
}
