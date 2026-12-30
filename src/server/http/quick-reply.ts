import { actorDe } from "@/server/actividad/constancia";
import { conSesion } from "@/server/http/compartido";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";
import {
  borrarRespuesta,
  editarRespuesta,
  QuickReplyError,
  respuestaSchema,
} from "@/server/quick-replies";
import { exigirPrecondicion } from "@/server/peticion-interna";


type Params = { params: Promise<{ id: string }> };

/** 049 — Editar una respuesta rápida: solo quien configura. */
export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  if (!permite(session, "respuestas.gestionar", canConfigure(session.role))) {
    return apiError(403, "forbidden", "Solo quien administra edita respuestas rápidas");
  }
  const { id } = await ctx.params;
  const body = await parseBody(req, respuestaSchema);
  if (!body.ok) return body.response;
  try {
    return Response.json({ respuesta: await editarRespuesta(session.organizationId, id, body.data, actorDe(session)) });
  } catch (err) {
    if (err instanceof QuickReplyError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});

/** Borrar: solo quien configura. */
export const DELETE = conSesion(async (session, req: Request, ctx: Params) => {
  if (!permite(session, "respuestas.gestionar", canConfigure(session.role))) {
    return apiError(403, "forbidden", "Solo quien administra borra respuestas rápidas");
  }
  const { id } = await ctx.params;
  try {
    await borrarRespuesta(session.organizationId, id, actorDe(session), (tx) => exigirPrecondicion(req, tx));
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof QuickReplyError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
