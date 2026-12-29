import { apiError, parseBody, withAuth } from "@/lib/api";
import { reposicionSchema } from "@/lib/inventario-reposicion";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { guardarReposicion } from "@/server/orders/reposicion";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, request: Request, { params }: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, reposicionSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await params;
  const guardado = await guardarReposicion({
    organizationId: session.organizationId, itemId: id, actorUserId: session.userId,
  }, parsed.data);
  if (!guardado && parsed.data.modo === "planificar") {
    return apiError(404, "not_found", "No existe un artículo con ese ID.");
  }
  if (!guardado) return apiError(409, "reposicion_no_aplicada", "No se pudo registrar la llegada: revisa el artículo y el límite de existencia.");
  return Response.json({ ok: true });
});
