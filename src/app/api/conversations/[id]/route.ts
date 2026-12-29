import { log } from "@/lib/log-seguro";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";
import { newId } from "@/lib/db/ids";
import { construirEventoOlvido } from "@/server/brains/contract";
import { avisarOlvido, type ResultadoOlvido } from "@/server/brains/deliver";
import { publish } from "@/server/events/bus";
import { eliminarConversacion } from "@/server/inbox/eliminar";
import { serializeConversation, getConversation, updateConversation } from "@/server/inbox/queries";
import { bloqueoModuloAgente } from "@/server/agent/http";
import { businessTimezone } from "@/server/analytics/period";
import { formatearFecha } from "@/lib/fechas";
import {
  puedeUsarPrivacidad,
  registrarDenegacionPrivacidad,
} from "@/server/privacidad/guardia";
import { leerAlcanceBorrado } from "@/server/privacidad/alcance-borrado";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  aiEnabled: z.boolean().optional(),
  reactivate: z.boolean().optional(),
  markRead: z.boolean().optional(),
  /** 076 — Duración de la pausa al apagar la IA de esta conversación. */
  pauseFor: z.enum(["1h", "manana", "indefinida"]).optional(),
});

type Params = { params: Promise<{ id: string }> };

export const PATCH = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  // 2.2 — Las acciones de IA (pausar/reactivar) no existen con el módulo
  // deshabilitado o sin activar; marcar leído sigue funcionando en la
  // Bandeja manual. 404 para no revelar el módulo.
  const tocaIa =
    body.data.aiEnabled !== undefined ||
    body.data.reactivate !== undefined ||
    body.data.pauseFor !== undefined;
  if (tocaIa) {
    const bloqueo = await bloqueoModuloAgente(session.organizationId);
    if (bloqueo) return bloqueo;
  }

  const updated = await updateConversation(session.organizationId, id, body.data);
  if (!updated) return apiError(404, "not_found", "Conversación no encontrada");

  const row = await getConversation(session.organizationId, id);
  if (row) {
    const dto = serializeConversation(
      row.conversation,
      row.contact,
      null,
      null,
      row.anuncio
    );
    publish(session.organizationId, {
      type: "conversation.updated",
      data: { conversation: dto },
    });
    return Response.json({ conversation: dto });
  }
  return Response.json({ conversation: null });
});

const idSchema = z
  .string()
  .regex(/^[A-Za-z0-9_.:-]{1,160}$/, "Identificador no válido");

/**
 * 026 — Elimina SOLO la conversación y le pide al cerebro que la olvide.
 *
 * 118 (cierre temporal, opción A): `?contacto=1` (borrar a la persona) queda
 * rechazado en servidor hasta que exista el flujo seguro de Privacidad. La
 * query se valida sin ambigüedades: valores desconocidos o duplicados → 422 y
 * nunca se degradan a borrado de hilo. Sin `contacto` o `contacto=0` se
 * conserva el contrato legítimo de solo hilo.
 */
export const DELETE = withAuth(async (session, req: Request, ctx: Params) => {
  if (!permite(session, "conversaciones.eliminar", canConfigure(session.role))) {
    return apiError(
      403,
      "forbidden",
      "Solo quien administra el negocio puede eliminar conversaciones"
    );
  }

  const lectura = leerAlcanceBorrado(req.url);
  if (!lectura.ok) {
    return apiError(422, "invalid_query", "Parámetros de eliminación inválidos");
  }
  const alcance = lectura.alcance;

  if (alcance === "contacto") {
    if (!puedeUsarPrivacidad(session)) {
      await registrarDenegacionPrivacidad(session, "privacidad.eliminar_contacto");
      return apiError(
        403,
        "forbidden",
        "Solo Propietario o Administrador pueden eliminar el contacto"
      );
    }
    // Autorizado, pero la eliminación completa está cerrada hasta que 118
    // tenga ejecutor seguro. No se toca nada ni se emite ningún evento.
    await registrarDenegacionPrivacidad(session, "privacidad.eliminar_contacto");
    return apiError(
      409,
      "eliminacion_contacto_no_disponible",
      "La eliminación completa de un cliente está deshabilitada hasta que exista el flujo seguro de Privacidad. Revisa o exporta sus datos desde «Eliminar datos personales» en la ficha; para borrar solo la conversación, usa la opción de conversación."
    );
  }

  const { id } = await ctx.params;
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return apiError(404, "not_found", "Conversación no encontrada");

  const resultado = await eliminarConversacion(session.organizationId, parsedId.data, "hilo", session.userId);
  if (!resultado.ok) {
    if (resultado.motivo === "cita_pendiente") {
      const zona = await businessTimezone(session.organizationId);
      const fecha = formatearFecha(resultado.cuando, { zona, hoy: new Date() });
      return apiError(
        409,
        "cita_pendiente",
        `Tiene una cita agendada para el ${fecha}. Cancélala en Citas antes de eliminar.`
      );
    }
    if (resultado.motivo === "eliminacion_contacto_no_disponible") {
      await registrarDenegacionPrivacidad(session, "privacidad.eliminar_contacto");
      return apiError(
        409,
        "eliminacion_contacto_no_disponible",
        "La eliminación completa de un cliente está deshabilitada hasta que exista el flujo seguro de Privacidad."
      );
    }
    return apiError(404, "not_found", "Conversación no encontrada");
  }

  // Irreversible y sin papelera: que al menos quede quién y cuándo. Solo ids.
  log.info(
    "bandeja", "hilo eliminado", { usuario: session.userId, conversacion: id, organizacion: session.organizationId }
  );

  // El aviso va DESPUÉS del borrado y no lo condiciona: lo que se pidió ya
  // pasó, y un cerebro caído no puede dejar la conversación en la bandeja.
  let agente: ResultadoOlvido = "no_aplica";
  const deletedAt = new Date();
  for (const conversacion of resultado.conversaciones) {
    const aviso = await avisarOlvido(
      construirEventoOlvido({
        eventId: newId("olvido"),
        organization: resultado.organization,
        conversation: conversacion,
        contact: resultado.contact,
        deletedAt,
      })
    );
    if (aviso === "sin_confirmar" || agente === "no_aplica") agente = aviso;
  }

  for (const conversacion of resultado.conversaciones) {
    publish(session.organizationId, {
      type: "conversation.deleted",
      data: {
        conversationId: conversacion.id,
        contactId: resultado.contact.id,
        contactDeleted: false,
      },
    });
  }
  return Response.json({ ok: true, alcance: "hilo", agente });
});
