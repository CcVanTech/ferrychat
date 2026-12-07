import { z } from "zod";

/**
 * Campos de un artículo que se editan después del alta. El SKU no entra: es la
 * llave de la importación y de los pedidos. La existencia no entra: solo cambia
 * por ajustes con trazabilidad (`/api/inventory/[id]/adjust`).
 *
 * Un cambio de precio o de IVA no toca los pedidos ya confirmados: cada línea
 * guardó su precio al confirmar.
 */
export const articuloPatchSchema = z.object({
  priceMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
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
}).strict().refine(
  (cambios) => Object.values(cambios).some((valor) => valor !== undefined),
  { message: "Indica al menos un campo a cambiar" }
);

export type ArticuloPatch = z.infer<typeof articuloPatchSchema>;
