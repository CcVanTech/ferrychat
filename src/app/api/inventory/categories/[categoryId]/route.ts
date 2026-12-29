import { actorDe } from "@/server/actividad/constancia";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { actualizarCategoria, eliminarCategoria } from "@/server/orders/categorias";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

type Context = { params: Promise<{ categoryId: string }> };
export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  active: z.boolean().optional(),
  /** `null` quita el ícono; omitirlo lo conserva. */
  icon: z.string().max(64).nullable().optional(),
}).strict().refine(
  (cambios) => Object.values(cambios).some((valor) => valor !== undefined),
  { message: "Indica al menos un campo a cambiar" }
);

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", "Solo un administrador puede editar categorías");
  const parsed = await parseBody(request, patchSchema);
  if (!parsed.ok) return parsed.response;
  const { categoryId } = await context.params;
  const resultado = await actualizarCategoria({
    organizationId: session.organizationId, categoryId, ...parsed.data,
  }, actorDe(session));
  switch (resultado.status) {
    case "not_found": return apiError(404, "not_found", "No existe una categoría con ese ID");
    case "existe": return apiError(409, "categoria_existe", "Ya existe una categoría con ese nombre");
    case "nombre_invalido": return apiError(422, "invalid_body", resultado.message);
    case "icono_invalido": return apiError(422, "icono_invalido", "El ícono no está en la lista");
    default: return Response.json({ category: resultado.category });
  }
});

/** `?moveTo=<id|none>`: obligatorio si la categoría tiene artículos. */
export const DELETE = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", "Solo un administrador puede eliminar categorías");
  const { categoryId } = await context.params;
  const moveTo = new URL(request.url).searchParams.get("moveTo")?.trim() || undefined;
  const resultado = await eliminarCategoria({ organizationId: session.organizationId, categoryId, moveTo }, actorDe(session));
  switch (resultado.status) {
    case "not_found": return apiError(404, "not_found", "No existe una categoría con ese ID");
    case "con_articulos":
      return apiError(409, "categoria_con_articulos",
        `La categoría tiene ${resultado.count} artículo(s): indica a dónde van con moveTo`);
    case "move_to_invalido":
      return apiError(422, "moveTo_invalido", "El destino debe ser «none» u otra categoría activa");
    case "conflicto":
      return apiError(409, "conflicto", "Un artículo se asignó a la categoría mientras se eliminaba: reintenta");
    default: return Response.json({ deleted: true, moved: resultado.moved });
  }
});
