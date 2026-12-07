import { withAuth, apiError, parseBody } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";
import { deleteInventoryItem, updateInventoryItem } from "@/server/orders/service";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, articuloPatchSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const item = await updateInventoryItem({
    organizationId: session.organizationId, itemId: id, patch: parsed.data,
  });
  if (!item) return apiError(404, "not_found", "No existe un artículo con ese ID");
  return Response.json({ item });
});

/** Borra solo un artículo sin movimientos ni pedidos; si tiene historial, 409 (se desactiva). */
export const DELETE = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await context.params;
  const resultado = await deleteInventoryItem({ organizationId: session.organizationId, itemId: id });
  if (resultado.status === "not_found") return apiError(404, "not_found", "No existe un artículo con ese ID");
  if (resultado.status === "tiene_historial") {
    return apiError(409, "tiene_historial", "Tiene movimientos o pedidos: se desactiva en lugar de borrarse");
  }
  return Response.json({ deleted: true });
});
