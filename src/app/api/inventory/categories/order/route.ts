import { actorDe } from "@/server/actividad/constancia";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { listarCategorias, ordenarCategorias } from "@/server/orders/categorias";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

const ordenSchema = z.object({ ids: z.array(z.string().min(1).max(64)).max(1000) }).strict();

export const PUT = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", "Solo un administrador puede ordenar categorías");
  const parsed = await parseBody(request, ordenSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await ordenarCategorias({ organizationId: session.organizationId, ids: parsed.data.ids }, actorDe(session));
  if (resultado.status === "not_found") return apiError(404, "not_found", "Hay una categoría que no existe");
  if (resultado.status === "orden_incompleto") {
    return apiError(422, "orden_incompleto", "La lista debe traer todas las categorías, sin repetir");
  }
  const { categories } = await listarCategorias(session.organizationId);
  return Response.json({ categories });
});
