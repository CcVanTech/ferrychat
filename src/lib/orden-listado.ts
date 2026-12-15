/**
 * 080 — Ordenamiento de los listados (Pedidos, Inventario).
 *
 * Puro y sin React: el estado (`?orden=<id>&dir=asc`), su ciclo, la validación
 * contra las columnas que existen y los comparadores. `VistaConmutable` lo usa
 * para la tabla y para cada día de la lista.
 */

export type Direccion = "asc" | "desc";
export type EstadoOrden = { id: string; dir: Direccion };

export const PARAM_ORDEN = "orden";
export const PARAM_DIR = "dir";

/**
 * Lee el orden de la URL. Un `orden` que no es una columna ordenable cae a
 * `null` (el orden por defecto de la pantalla); una `dir` ilegible, a `asc`.
 */
export function leerOrden(
  busqueda: string | URLSearchParams,
  idsValidos: readonly string[]
): EstadoOrden | null {
  const params = typeof busqueda === "string" ? new URLSearchParams(busqueda) : busqueda;
  const id = params.get(PARAM_ORDEN);
  if (!id || !idsValidos.includes(id)) return null;
  return { id, dir: params.get(PARAM_DIR) === "desc" ? "desc" : "asc" };
}

/** Escribe (o quita, con `null`) el orden sobre una cadena de búsqueda. */
export function escribirOrden(busqueda: string, estado: EstadoOrden | null): string {
  const params = new URLSearchParams(busqueda);
  params.delete(PARAM_ORDEN);
  params.delete(PARAM_DIR);
  if (estado) {
    params.set(PARAM_ORDEN, estado.id);
    params.set(PARAM_DIR, estado.dir);
  }
  return params.toString();
}

/** Clic en un encabezado: columna nueva → asc; la misma alterna asc ↔ desc. */
export function siguienteOrden(actual: EstadoOrden | null, id: string): EstadoOrden {
  if (!actual || actual.id !== id) return { id, dir: "asc" };
  return { id, dir: actual.dir === "asc" ? "desc" : "asc" };
}

export function ariaSortDe(
  actual: EstadoOrden | null,
  id: string
): "ascending" | "descending" | "none" {
  if (!actual || actual.id !== id) return "none";
  return actual.dir === "asc" ? "ascending" : "descending";
}

// ── Comparadores (ascendentes; la dirección se aplica aparte) ───────────────

/** Texto sin distinguir mayúsculas ni acentos, con las reglas del español. */
export function compararTexto(a: string, b: string): number {
  return a.localeCompare(b, "es", { sensitivity: "base", numeric: true });
}

export function compararNumero(a: number, b: number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

/** Por instante (ISO). Una fecha ilegible cuenta como la más antigua. */
export function compararInstante(a: string, b: string): number {
  const ms = (v: string) => {
    const t = Date.parse(v);
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
  };
  return compararNumero(ms(a), ms(b));
}

/** Invierte un comparador si la dirección es `desc`. */
export function conDireccion<T>(
  comparar: (a: T, b: T) => number,
  dir: Direccion
): (a: T, b: T) => number {
  return dir === "asc" ? comparar : (a, b) => comparar(b, a);
}

/** Copia ordenada; `Array.prototype.sort` es estable, los empates conservan su sitio. */
export function ordenarPor<T>(
  items: readonly T[],
  comparar: (a: T, b: T) => number,
  dir: Direccion
): T[] {
  return [...items].sort(conDireccion(comparar, dir));
}
