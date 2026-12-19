/**
 * 083 — Pedidos fijados del panel: ids de pedido, en el orden en que se
 * fijaron, guardados en el navegador (nada viaja al servidor).
 *
 * Es una ayuda local, como los borradores (051) y la vista de pedidos: ningún
 * valor roto ni fallo de almacenamiento puede dejar la lista sin pintarse.
 */

export const CLAVE_PEDIDOS_FIJADOS = "ferrychat.pedidos.fijados";

/**
 * Tope de ids que se conservan al guardar. No es un límite de uso: solo evita
 * que la clave crezca sin fin con pedidos que ya no existen (se queda con los
 * fijados más recientes).
 */
export const MAX_FIJADOS_GUARDADOS = 500;

export type Almacen = Pick<Storage, "getItem" | "setItem">;

/** Lo que se leyó, tolerante: descarta lo que no es cadena y los duplicados. */
export function normalizarFijados(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  const vistos = new Set<string>();
  for (const v of valor) {
    if (typeof v === "string" && v.trim() !== "") vistos.add(v);
  }
  return [...vistos];
}

/** Texto crudo del almacén → ids. Vacío, roto o de otra forma: lista vacía. */
export function leerFijadosDeTexto(crudo: string | null | undefined): string[] {
  if (!crudo) return [];
  try {
    return normalizarFijados(JSON.parse(crudo) as unknown);
  } catch {
    return [];
  }
}

/** Pura (almacén inyectado): los ids fijados. Nunca lanza. */
export function leerFijadosEn(almacen: Almacen, clave: string = CLAVE_PEDIDOS_FIJADOS): string[] {
  try {
    return leerFijadosDeTexto(almacen.getItem(clave));
  } catch {
    return [];
  }
}

/**
 * Lo que se escribe: normalizado y acotado. La poda va aquí (al guardar un
 * cambio) y no al leer, para que un fijado que reaparece en otro filtro lo
 * conserve.
 */
export function prepararParaGuardar(ids: readonly string[]): string[] {
  const limpios = normalizarFijados(ids);
  return limpios.length > MAX_FIJADOS_GUARDADOS ? limpios.slice(-MAX_FIJADOS_GUARDADOS) : limpios;
}

/** Pura (almacén inyectado): guarda; true si quedó escrito. Nunca lanza. */
export function guardarFijadosEn(
  almacen: Almacen, ids: readonly string[], clave: string = CLAVE_PEDIDOS_FIJADOS
): boolean {
  try {
    almacen.setItem(clave, JSON.stringify(prepararParaGuardar(ids)));
    return true;
  } catch {
    return false;
  }
}

/** Fijar agrega al final del bloque de fijados; quitar lo saca. Idempotente por id. */
export function alternarFijado(fijados: readonly string[], id: string): string[] {
  return fijados.includes(id) ? fijados.filter((f) => f !== id) : [...fijados, id];
}

/**
 * Los fijados primero, en el orden en que se fijaron; el resto, tal como venía.
 * Un id fijado que no está en `items` (cerrado, fuera del filtro) se ignora.
 * No muta.
 */
export function ordenarConFijados<T extends { id: string }>(items: readonly T[], fijados: readonly string[]): T[] {
  if (fijados.length === 0) return [...items];
  const porId = new Map(items.map((i) => [i.id, i] as const));
  const arriba: T[] = [];
  const puestos = new Set<string>();
  for (const id of fijados) {
    const item = porId.get(id);
    if (item && !puestos.has(id)) {
      arriba.push(item);
      puestos.add(id);
    }
  }
  return [...arriba, ...items.filter((i) => !puestos.has(i.id))];
}
