import { z } from "zod";
import { descripcionArticuloSchema } from "@/lib/inventario-ficha";
import { idFamiliaSchema } from "@/server/orders/familia-id";

/**
 * Campos de un artículo que se editan después del alta. El SKU entra desde 081 F3c
 * (es la llave de la importación CSV: ver el análisis en `specs/081-catalogo-visual`).
 * La existencia no entra: solo cambia
 * por ajustes con trazabilidad (`/api/inventory/[id]/adjust`).
 *
 * Un cambio de precio o de IVA no toca los pedidos ya confirmados: cada línea
 * guardó su precio al confirmar.
 */
export const articuloPatchSchema = z.object({
  /**
   * 081 (F3c) — nombre y SKU editables por cualquier miembro, con las mismas reglas que el
   * alta (recortados, 1–160 y 1–80). El SKU es único por organización: un duplicado es
   * 409 `sku_duplicado` (ver `updateInventoryItem`).
   */
  name: z.string().trim().min(1).max(160).optional(),
  sku: z.string().trim().min(1).max(80).optional(),
  description: descripcionArticuloSchema.optional(),
  priceMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  /** 115 — costo unitario opcional; `null` quita el costo registrado. Solo con `inventario.costos`. */
  costMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  /** Tasa en puntos base; `null` quita el IVA del artículo. */
  taxRateBps: z.number().int().min(0).max(10_000).nullable().optional(),
  minimumStock: z.number().int().min(0).max(2_000_000_000).optional(),
  /**
   * Activo/inactivo. Un artículo inactivo deja de ofrecerse en pedidos, pero
   * conserva su historial. Nunca toca la existencia.
   */
  active: z.boolean().optional(),
  /** 081 — categoría del artículo; `null` la quita. Cualquier miembro puede asignarla. */
  categoryId: z.string().min(1).max(64).nullable().optional(),
  familyId: idFamiliaSchema.nullable().optional(),
  /**
   * 081 (F3b) — apariencia. Llegan como texto y la lista cerrada la valida
   * `aparienciaInvalida` (422 `icono_invalido` | `ajuste_invalido` | `fondo_invalido`);
   * `icon: null` quita el ícono propio. Cualquier miembro puede cambiarla.
   */
  icon: z.string().min(1).max(40).nullable().optional(),
  imageFit: z.string().min(1).max(20).optional(),
  imageBg: z.string().min(1).max(20).optional(),
}).strict().refine(
  (cambios) => Object.values(cambios).some((valor) => valor !== undefined),
  { message: "Indica al menos un campo a cambiar" }
);

export type ArticuloPatch = z.infer<typeof articuloPatchSchema>;
