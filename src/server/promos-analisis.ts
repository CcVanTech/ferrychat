import { asc } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { canConfigure } from "@/lib/auth/roles";
import { permite, type Autorizacion } from "@/server/permisos/politica";
import { getBranding } from "@/server/branding";
import { DEFAULT_CURRENCY } from "@/lib/money";
import {
  evaluarAvisosPromocion, paginarAnalisis, type PromoAnalisisConfig,
  type RespuestaAnalisisPromocion,
} from "@/lib/promos-analisis";

/** 117 — La consulta de costos para analizar promociones exige ambos permisos. */
export function puedeAnalizarPromociones(actor: Autorizacion, role: string | null | undefined): boolean {
  return permite(actor, "promociones.gestionar", canConfigure(role))
    && permite(actor, "inventario.costos", canConfigure(role));
}

/**
 * Evalúa la promoción con el catálogo completo de la organización en una sola
 * consulta por página (nunca una consulta por artículo), acotada por
 * organización con `scoped()`. El resultado se pagina en memoria.
 */
export async function analizarPromocionParaCatalogo(input: {
  organizationId: string;
  config: PromoAnalisisConfig;
  pagina: number;
  porPagina: number;
}): Promise<RespuestaAnalisisPromocion> {
  const db = getDb();
  const item = schema.inventoryItem;
  const familia = schema.inventoryFamily;
  const [items, familias, branding] = await Promise.all([
    db.select({
      id: item.id, sku: item.sku, name: item.name, active: item.active,
      priceMinor: item.priceMinor, costMinor: item.costMinor,
      familyId: item.familyId, categoryId: item.categoryId,
    }).from(item)
      .where(scoped(item.organizationId, input.organizationId))
      .orderBy(asc(item.sku), asc(item.id)),
    db.select({ id: familia.id, parentId: familia.parentId }).from(familia)
      .where(scoped(familia.organizationId, input.organizationId)),
    getBranding(input.organizationId).catch(() => null),
  ]);
  const resultado = evaluarAvisosPromocion({
    items,
    familias,
    catalogCurrency: branding?.currency ?? DEFAULT_CURRENCY,
    config: input.config,
  });
  return paginarAnalisis(resultado, input.pagina, input.porPagina);
}
