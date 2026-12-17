import { sesionPuede } from "@/server/business";
import { MENSAJE_SIN_PERMISO } from "@/lib/permisos";
import { withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { and, asc, eq } from "drizzle-orm";
import { apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { urlDeImagenDeArticulo } from "@/lib/inventario-imagen";
import { MENSAJES_APARIENCIA_INVALIDA, aparienciaInvalida } from "@/lib/inventario-apariencia";
import { esFkDeCategoria, validarCategoriaDeArticulo } from "@/server/orders/categorias";
import { familiaValida } from "@/server/orders/familias";
import { createInventoryItem } from "@/server/orders/service";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const item = schema.inventoryItem;
  const cat = schema.inventoryCategory;
  const rows = await getDb().select({
    item,
    categoria: { id: cat.id, name: cat.name, icon: cat.icon, active: cat.active },
  }).from(item)
    .leftJoin(cat, and(eq(cat.id, item.categoryId), eq(cat.organizationId, item.organizationId)))
    .where(scoped(item.organizationId, session.organizationId))
    .orderBy(asc(item.name));
  // Se conservan todos los campos de la fila (080) y se añaden los de 081.
  return Response.json({
    items: rows.map(({ item: fila, categoria }) => ({
      ...fila,
      category: categoria?.id ? categoria : null,
      imageUrl: urlDeImagenDeArticulo(fila.imageAssetId),
    })),
  });
});

const itemSchema = z.object({
  sku: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  unit: z.string().trim().min(1).max(32),
  priceMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  taxRateBps: z.number().int().min(0).max(10_000).nullable().default(null),
  stock: z.number().int().min(0).max(2_000_000_000).default(0),
  minimumStock: z.number().int().min(0).max(2_000_000_000).default(0),
  categoryId: z.string().min(1).max(64).nullable().optional(),
  familyId: z.string().min(1).max(64).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  // 081 (F3b) — apariencia opcional; la lista cerrada la valida `aparienciaInvalida`.
  icon: z.string().min(1).max(40).nullable().optional(),
  imageFit: z.string().min(1).max(20).optional(),
  imageBg: z.string().min(1).max(20).optional(),
}).strict();

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!(await sesionPuede(session, "inventario"))) return apiError(403, "forbidden", MENSAJE_SIN_PERMISO);
  const parsed = await parseBody(request, itemSchema);
  if (!parsed.ok) return parsed.response;
  const apariencia = aparienciaInvalida(parsed.data);
  if (apariencia) return apiError(422, apariencia, MENSAJES_APARIENCIA_INVALIDA[apariencia]);
  const categoria = await validarCategoriaDeArticulo({
    organizationId: session.organizationId, categoryId: parsed.data.categoryId,
  });
  if (categoria === "categoria_invalida") return apiError(422, "categoria_invalida", "La categoría no existe");
  if (categoria === "categoria_inactiva") return apiError(422, "categoria_inactiva", "La categoría está desactivada");
  if (!(await familiaValida(session.organizationId, parsed.data.familyId))) {
    return apiError(422, "familia_invalida", "La familia no existe");
  }
  let item: { id: string } | null;
  try {
    item = await createInventoryItem({ ...parsed.data, organizationId: session.organizationId });
  } catch (error) {
    // La categoría se borró entre la validación y el alta: la FK es la defensa final.
    if (esFkDeCategoria(error)) return apiError(422, "categoria_invalida", "La categoría no existe");
    throw error;
  }
  if (!item) return apiError(409, "sku_exists", "Ya existe un artículo con ese SKU");
  return Response.json({ item }, { status: 201 });
});
