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
import { puedeUsarPrivacidad } from "@/server/privacidad/guardia";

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

/**
 * 026 — Elimina la conversación y le pide al cerebro que la olvide.
 *
 * `?contacto=1` se lleva además a la persona: contacto, lead y citas pasadas.
 * Es irreversible en los dos casos, y por eso exige rol de configuración
 * (propietario o administrador) y no solo operar la bandeja.
 */
export const DELETE = withAuth(async (session, req: Request, ctx: Params) => {
  if (!permite(session, "conversaciones.eliminar", canConfigure(session.role))) {
    return apiError(
      403,
      "forbidden",
      "Solo quien administra el negocio puede eliminar conversaciones"
    );
  }
  const { id } = await ctx.params;
  const alcance =
    new URL(req.url).searchParams.get("contacto") === "1" ? "contacto" : "hilo";

  // 118 — Borrar a la persona entera (026 con ?contacto=1) queda sujeto a la
  // misma guardia de privacidad: solo Propietario o perfil comercial Admin,
  // sin perfiles personalizados ni excepciones. Borrar solo el hilo conserva
  // su regla histórica (`conversaciones.eliminar`).
  if (alcance === "contacto" && !puedeUsarPrivacidad(session)) {
    return apiError(
      403,
      "forbidden",
      "Solo Propietario o Administrador pueden eliminar el contacto"
    );
  }

  const resultado = await eliminarConversacion(session.organizationId, id, alcance);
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
    if (resultado.motivo === "contacto_con_pedidos") {
      const n = resultado.pedidos;
      return apiError(
        409,
        "contacto_con_pedidos",
        `Esta persona tiene ${n} ${n === 1 ? "pedido registrado" : "pedidos registrados"} que se conservan por contabilidad, así que no se puede eliminar el contacto completo. Puedes eliminar solo la conversación: el contacto y sus pedidos permanecen.`
      );
    }
    return apiError(404, "not_found", "Conversación no encontrada");
  }

  // Irreversible y sin papelera: que al menos quede quién y cuándo. Solo ids.
  console.info(
    `[bandeja] ${session.userId} eliminó ${id} (${alcance}) en ${session.organizationId}`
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
        contactDeleted: alcance === "contacto",
      },
    });
  }
  return Response.json({ ok: true, alcance, agente });
});
