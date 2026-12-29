import { actorDe } from "@/server/actividad/constancia";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { editarPromo, eliminarPromo } from "@/server/promos";
import { editarPromoSchema, idPromoSchema } from "@/server/promos-http";

type Contexto = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const PATCH = withAuth(async (session, request: Request, contexto: Contexto) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!permite(session, "promociones.gestionar", canConfigure(session.role))) {
    return apiError(403, "forbidden", "No tienes permiso para administrar promociones");
  }
  const id = idPromoSchema.safeParse((await contexto.params).id);
  if (!id.success) return apiError(404, "not_found", "El código no existe en este negocio");
  const parsed = await parseBody(request, editarPromoSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await editarPromo(session.organizationId, session.userId, id.data, parsed.data);
  if (!resultado.ok) return apiError(resultado.status, resultado.code, resultado.message);
  return Response.json({ promo: resultado.promo });
});

export const DELETE = withAuth(async (session, _request: Request, contexto: Contexto) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!permite(session, "promociones.gestionar", canConfigure(session.role))) {
    return apiError(403, "forbidden", "No tienes permiso para administrar promociones");
  }
  const id = idPromoSchema.safeParse((await contexto.params).id);
  if (!id.success) return apiError(404, "not_found", "El código no existe en este negocio");
  const resultado = await eliminarPromo(session.organizationId, id.data, actorDe(session));
  if (!resultado.ok) return apiError(resultado.status, resultado.code, resultado.message);
  return Response.json({ deleted: true });
});
