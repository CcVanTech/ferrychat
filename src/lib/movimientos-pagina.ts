/**
 * 080 — Paginación numerada de los movimientos de inventario (offset).
 *
 * Puro. Offset y no keyset a propósito: con números de página la persona
 * necesita saltar a cualquiera. El costo asumido es que un movimiento nuevo
 * puede empujar una fila a la página vecina entre dos consultas.
 */

export const MOVIMIENTOS_POR_PAGINA = 20;
export const MOVIMIENTOS_LIMITE_MAXIMO = 100;

/** Cuántas páginas hay. Con 0 filas hay una (vacía): la interfaz nunca queda en «página 0». */
export function totalDePaginas(total: number, tamano: number): number {
  if (!Number.isFinite(total) || total <= 0 || tamano <= 0) return 1;
  return Math.ceil(total / tamano);
}

/** La página pedida, o la última válida si se pasó (y la primera si es ilegible). */
export function paginaEfectiva(pedida: number, total: number, tamano: number): number {
  const ultima = totalDePaginas(total, tamano);
  if (!Number.isFinite(pedida) || pedida < 1) return 1;
  return Math.min(Math.floor(pedida), ultima);
}

export type NumeroDePagina = number | "…";

/**
 * Los botones numerados: primera y última siempre, `vecinas` a cada lado de la
 * actual y «…» donde se salta. Nunca repite ni deja un hueco de una sola
 * página (en ese caso muestra el número en vez de la elipsis).
 */
export function numerosDePagina(actual: number, paginas: number, vecinas = 1): NumeroDePagina[] {
  if (paginas <= 1) return [1];
  const visibles = new Set<number>([1, paginas]);
  for (let p = actual - vecinas; p <= actual + vecinas; p++) {
    if (p >= 1 && p <= paginas) visibles.add(p);
  }
  const orden = [...visibles].sort((a, b) => a - b);
  const salida: NumeroDePagina[] = [];
  orden.forEach((p, i) => {
    const previo = orden[i - 1];
    if (previo !== undefined && p - previo > 1) {
      salida.push(p - previo === 2 ? previo + 1 : "…");
    }
    salida.push(p);
  });
  return salida;
}
