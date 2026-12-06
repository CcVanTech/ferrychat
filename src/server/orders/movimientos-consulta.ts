import { z } from "zod";

/**
 * 080 — Filtros que comparten la lista de movimientos y su exportación CSV:
 * tipo, artículo, búsqueda libre y rango de fechas (ISO). El rango es
 * `[desde, hasta)`: un `hasta` igual a `desde` no devuelve nada y se rechaza.
 */
export const filtrosMovimientos = {
  tipo: z.enum(["ajuste", "confirmacion", "cancelacion"]).optional(),
  itemId: z.string().min(1).max(64).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
};

/** Mensaje de error cuando el rango viene invertido o vacío. */
export function errorDeRango(desde?: Date, hasta?: Date): string | null {
  if (!desde || !hasta) return null;
  return desde.getTime() < hasta.getTime()
    ? null
    : "desde debe ser anterior a hasta";
}
