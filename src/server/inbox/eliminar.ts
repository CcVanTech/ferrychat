import { actorDe, anotar } from "@/server/actividad/constancia";
import { log } from "@/lib/log-seguro";
import { and, eq, gt, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { vaciarFicha } from "@/server/bot/ficha";
import type { CanalDelEvento } from "@/server/brains/contract";
import { deleteMediaFile } from "@/server/whatsapp/media";

/**
 * 026 — Eliminar SOLO una conversación, por petición explícita de quien
 * administra el negocio.
 *
 * 118 (cierre temporal, opción A): la eliminación completa de la persona
 * (`alcance = "contacto"`) está deshabilitada hasta que exista el flujo seguro
 * de Privacidad. Tanto la ruta como este servicio la rechazan antes de tocar
 * datos; nunca se degrada a borrado de hilo. El contrato de solo hilo se
 * conserva: se van los mensajes, sus adjuntos y la ficha; el contacto, su lead,
 * sus etapas, su consentimiento y sus pedidos se quedan.
 */

export type AlcanceBorrado = "hilo" | "contacto";

export type ConversacionEliminada = {
  id: string;
  channel: CanalDelEvento;
};

export type ResultadoEliminar =
  | {
      ok: true;
      alcance: "hilo";
      organization: { id: string; slug: string | null };
      contact: { id: string; identity: string };
      conversaciones: ConversacionEliminada[];
    }
  | { ok: false; motivo: "no_encontrada" }
  | { ok: false; motivo: "cita_pendiente"; cuando: Date }
  | { ok: false; motivo: "eliminacion_contacto_no_disponible" };

export async function eliminarConversacion(
  organizationId: string,
  conversationId: string,
  alcance: AlcanceBorrado,
  userId?: string
): Promise<ResultadoEliminar> {
  // Cierre 026/118: la persona entera no se borra por esta vía ni por
  // servicio directo. No hay transacción ni efectos previos.
  if (alcance === "contacto") {
    return { ok: false, motivo: "eliminacion_contacto_no_disponible" };
  }

  const db = getDb();
  const archivos: string[] = [];

  const resultado = await db.transaction(async (tx): Promise<ResultadoEliminar> => {
    const [org] = await tx
      .select({ id: schema.organization.id, slug: schema.organization.slug })
      .from(schema.organization)
      .where(eq(schema.organization.id, organizationId))
      .limit(1);
    if (!org) return { ok: false, motivo: "no_encontrada" };

    const [fila] = await tx
      .select({
        conversation: schema.conversation,
        contact: schema.contact,
      })
      .from(schema.conversation)
      .innerJoin(
        schema.contact,
        and(
          eq(schema.contact.organizationId, schema.conversation.organizationId),
          eq(schema.contact.id, schema.conversation.contactId)
        )
      )
      .where(
        scoped(
          schema.conversation.organizationId,
          organizationId,
          eq(schema.conversation.id, conversationId)
        )
      )
      // Dos personas eliminando a la vez: la segunda espera y luego no la
      // encuentra, en vez de borrar a medias.
      .for("update")
      .limit(1);
    // Una conversación del Laboratorio no vive en la bandeja: por aquí no
    // existe. Sus corridas se limpian desde el Laboratorio.
    if (!fila || fila.conversation.isTest) return { ok: false, motivo: "no_encontrada" };
    const { contact } = fila;

    /**
     * Una cita por venir detiene el borrado del hilo. La cita sobrevive
     * (`conversation_id` queda en NULL), pero su recordatorio se manda POR la
     * conversación: sin ella no saldría.
     */
    const [cita] = await tx
      .select({ cuando: schema.booking.scheduledAt })
      .from(schema.booking)
      .where(
        scoped(
          schema.booking.organizationId,
          organizationId,
          eq(schema.booking.status, "agendada"),
          eq(schema.booking.isTest, false),
          gt(schema.booking.scheduledAt, new Date()),
          eq(schema.booking.conversationId, conversationId)
        )
      )
      .orderBy(schema.booking.scheduledAt)
      .limit(1);
    if (cita) return { ok: false, motivo: "cita_pendiente", cuando: cita.cuando };

    // Los adjuntos se anotan ANTES de borrar: después ya no hay mensaje que
    // diga cuáles eran.
    const deMensajes = await tx
      .selectDistinct({ id: schema.message.mediaAssetId })
      .from(schema.message)
      .where(
        scoped(
          schema.message.organizationId,
          organizationId,
          eq(schema.message.conversationId, conversationId),
          isNotNull(schema.message.mediaAssetId)
        )
      );
    const deAnuncios = await tx
      .select({ id: schema.adAttribution.imageAssetId })
      .from(schema.adAttribution)
      .where(
        scoped(
          schema.adAttribution.organizationId,
          organizationId,
          eq(schema.adAttribution.conversationId, conversationId),
          isNotNull(schema.adAttribution.imageAssetId)
        )
      );
    const candidatos = [
      ...new Set(
        [...deMensajes, ...deAnuncios]
          .map((r) => r.id)
          .filter((id): id is string => Boolean(id))
      ),
    ];

    await tx
      .delete(schema.conversation)
      .where(
        scoped(
          schema.conversation.organizationId,
          organizationId,
          eq(schema.conversation.id, conversationId)
        )
      );
    // La ficha es lo que el agente fue aprendiendo de esta persona, y viaja
    // al cerebro en cada turno: dejarla sería borrar el hilo y conservar
    // justo lo que el agente recordaba de él.
    await vaciarFicha(tx, organizationId, contact.id);
    // La constancia sobrevive al hilo: apunta al contacto, por id.
    if (userId) {
      await anotar(tx, {
        organizationId, actor: actorDe({ userId }), accion: "conversacion.eliminada",
        objetivoTipo: "contacto", objetivoId: contact.id,
      });
    }

    if (candidatos.length > 0) {
      // Solo los adjuntos que ya nadie usa: la imagen de un anuncio puede
      // estar en otra conversación.
      const borrados = await tx
        .delete(schema.mediaAsset)
        .where(
          and(
            eq(schema.mediaAsset.organizationId, organizationId),
            inArray(schema.mediaAsset.id, candidatos),
            notExists(
              tx
                .select({ uno: sql`1` })
                .from(schema.message)
                .where(eq(schema.message.mediaAssetId, schema.mediaAsset.id))
            ),
            notExists(
              tx
                .select({ uno: sql`1` })
                .from(schema.adAttribution)
                .where(eq(schema.adAttribution.imageAssetId, schema.mediaAsset.id))
            ),
            // 081: la foto de un artículo es de ese artículo, nunca de una conversación.
            notExists(
              tx
                .select({ uno: sql`1` })
                .from(schema.inventoryItem)
                .where(eq(schema.inventoryItem.imageAssetId, schema.mediaAsset.id))
            )
          )
        )
        .returning({ id: schema.mediaAsset.id });
      archivos.push(...borrados.map((a) => a.id));
    }

    return {
      ok: true,
      alcance: "hilo",
      organization: org,
      contact: { id: contact.id, identity: contact.waIdentity },
      conversaciones: [{ id: fila.conversation.id, channel: fila.conversation.channel }],
    };
  });

  // Los archivos, DESPUÉS del commit: si la transacción se revierte, las
  // filas vuelven y sus archivos tienen que seguir ahí. Al revés solo queda
  // un archivo huérfano que nadie puede abrir, y no un mensaje sin adjunto.
  if (resultado.ok && archivos.length > 0) {
    const intentos = await Promise.allSettled(
      archivos.map((id) => deleteMediaFile(organizationId, id))
    );
    const fallidos = intentos.filter((r) => r.status === "rejected").length;
    if (fallidos > 0) {
      log.aviso(
        "bandeja", "adjuntos que no se pudieron borrar del volumen", { fallidos, total: archivos.length, organizacion: organizationId }
      );
    }
  }

  return resultado;
}
