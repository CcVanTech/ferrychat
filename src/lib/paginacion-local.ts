/**
 * 080 — Paginación en el cliente de los listados (Pedidos, Inventario).
 *
 * Puro. El listado ya viene filtrado y ordenado; aquí solo se decide qué
 * tajada se pinta y en qué página se está. Reutiliza las reglas de
 * `movimientos-pagina` (una lista vacía es «página 1 de 1», una página fuera
 * de rango cae a la última válida) para que el pie diga lo mismo en las dos
 * pantallas y en la pestaña Movimientos.
 */

import { paginaEfectiva, totalDePaginas } from "@/lib/movimientos-pagina";

export const FILAS_POR_PAGINA = 20;

export type PaginaLocal<T> = {
  items: T[];
  /** La página servida, ya recortada al rango válido. */
  pagina: number;
  paginas: number;
  total: number;
};

export function cortarPagina<T>(
  items: readonly T[],
  pagina: number,
  tamano: number = FILAS_POR_PAGINA
): PaginaLocal<T> {
  const total = items.length;
  const paginas = totalDePaginas(total, tamano);
  const actual = paginaEfectiva(pagina, total, tamano);
  const desde = (actual - 1) * tamano;
  return {
    items: items.slice(desde, desde + tamano),
    pagina: actual,
    paginas,
    total,
  };
}
