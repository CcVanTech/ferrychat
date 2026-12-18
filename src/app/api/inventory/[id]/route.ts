import { sesionPuede } from "@/server/business";
import { MENSAJE_SIN_PERMISO } from "@/lib/permisos";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";
import { MENSAJES_APARIENCIA_INVALIDA, aparienciaInvalida } from "@/lib/inventario-apariencia";
import { familiaValida } from "@/server/orders/familias";
import { rechazoDeEliminar, rechazoDePatch } from "@/server/orders/permisos";
import { esFkDeCategoria, validarCategoriaDeArticulo } from "@/server/orders/categorias";
import { SkuDuplicadoError, deleteInventoryItem, updateInventoryItem } from "@/server/orders/service";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, articuloPatchSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;
  const tocaPrecios = [d.priceMinor, d.taxRateBps, d.minimumStock, d.name, d.sku].some((x) => x !== undefined);
  if (tocaPrecios && !(await sesionPuede(session, "inventario"))) return apiError(403, "forbidden", MENSAJE_SIN_PERMISO);
  // Después de validar: el 403 solo aparece por lo que de verdad intenta, y un PATCH mixto se rechaza entero.
  const rechazo = rechazoDePatch(session.role, parsed.data);
  if (rechazo) return apiError(403, "forbidden", rechazo);
  const apariencia = aparienciaInvalida(parsed.data);
  if (apariencia) return apiError(422, apariencia, MENSAJES_APARIENCIA_INVALIDA[apariencia]);
  const { id } = await context.params;
  const categoria = await validarCategoriaDeArticulo({
    organizationId: session.organizationId, categoryId: parsed.data.categoryId, itemId: id,
  });
  if (categoria === "categoria_invalida") return apiError(422, "categoria_invalida", "La categoría no existe");
  if (categoria === "categoria_inactiva") return apiError(422, "categoria_inactiva", "La categoría está desactivada");
  if (!(await familiaValida(session.organizationId, parsed.data.familyId))) {
    return apiError(422, "familia_invalida", "La familia no existe");
  }
  let item;
  try {
    item = await updateInventoryItem({
      organizationId: session.organizationId, itemId: id, patch: parsed.data,
    });
  } catch (error) {
    if (error instanceof SkuDuplicadoError) return apiError(409, "sku_duplicado", "Ya existe otro artículo con ese SKU");
    // La categoría se borró entre la validación y el cambio: la FK es la defensa final.
    if (esFkDeCategoria(error)) return apiError(422, "categoria_invalida", "La categoría no existe");
    throw error;
  }
  if (!item) return apiError(404, "not_found", "No existe un artículo con ese ID");
  return Response.json({ item });
});

/** Borra solo un artículo sin movimientos ni pedidos; si tiene historial, 409 (se desactiva). */
export const DELETE = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const rechazo = rechazoDeEliminar(session.role);
  if (rechazo) return apiError(403, "forbidden", rechazo);
  const { id } = await context.params;
  const resultado = await deleteInventoryItem({ organizationId: session.organizationId, itemId: id });
  if (resultado.status === "not_found") return apiError(404, "not_found", "No existe un artículo con ese ID");
  if (resultado.status === "tiene_historial") {
    return apiError(409, "tiene_historial", "Tiene movimientos o pedidos: se desactiva en lugar de borrarse");
  }
  return Response.json({ deleted: true });
});
