/**
 * Columnas visibles de la tabla de Artículos (Inventario).
 *
 * Preferencia de ese navegador (como la vista de Pedidos, 080): clave propia,
 * nada viaja al servidor y ningún fallo de almacenamiento deja la tabla sin
 * columnas. Un valor vacío, roto o sin ninguna columna válida cae al valor
 * por defecto. Siempre queda al menos una columna visible.
 */

export const COLUMNAS_INVENTARIO = [
  { id: "sku", titulo: "SKU" },
  { id: "producto", titulo: "Producto" },
  { id: "existencia", titulo: "Existencia" },
  { id: "minimo", titulo: "Mínimo" },
  { id: "estado", titulo: "Estado" },
  { id: "precio", titulo: "Precio" },
  { id: "iva", titulo: "IVA" },
  { id: "actualizado", titulo: "Actualizado" },
] as const;

export type ColumnaInventarioId = (typeof COLUMNAS_INVENTARIO)[number]["id"];

export const CLAVE_COLUMNAS_INVENTARIO = "ferrychat-inventario-columnas";

/** IVA es opcional: arranca oculta. */
export const COLUMNAS_INVENTARIO_POR_DEFECTO: readonly ColumnaInventarioId[] =
  COLUMNAS_INVENTARIO.map((c) => c.id).filter((id) => id !== "iva");

const IDS: ReadonlySet<string> = new Set(COLUMNAS_INVENTARIO.map((c) => c.id));

/** Siempre en el orden canónico de la tabla, sin repetidas ni desconocidas. */
export function normalizarColumnas(valor: unknown): ColumnaInventarioId[] {
  if (!Array.isArray(valor)) return [...COLUMNAS_INVENTARIO_POR_DEFECTO];
  const elegidas = new Set(valor.filter((v): v is string => typeof v === "string" && IDS.has(v)));
  const ordenadas = COLUMNAS_INVENTARIO.map((c) => c.id).filter((id) => elegidas.has(id));
  return ordenadas.length > 0 ? ordenadas : [...COLUMNAS_INVENTARIO_POR_DEFECTO];
}

/** Marca o desmarca una columna; la última visible no se puede quitar. */
export function alternarColumna(
  visibles: readonly ColumnaInventarioId[],
  id: ColumnaInventarioId
): ColumnaInventarioId[] {
  if (visibles.includes(id)) {
    if (visibles.length <= 1) return [...visibles];
    return visibles.filter((v) => v !== id);
  }
  return normalizarColumnas([...visibles, id]);
}

type Almacen = Pick<Storage, "getItem" | "setItem">;

/** Pura (almacén inyectado). Nunca lanza. */
export function leerColumnasEn(almacen: Almacen): ColumnaInventarioId[] {
  try {
    const crudo = almacen.getItem(CLAVE_COLUMNAS_INVENTARIO);
    if (!crudo) return [...COLUMNAS_INVENTARIO_POR_DEFECTO];
    return normalizarColumnas(JSON.parse(crudo) as unknown);
  } catch {
    return [...COLUMNAS_INVENTARIO_POR_DEFECTO];
  }
}

/** Pura (almacén inyectado). Un fallo no rompe la pantalla. */
export function guardarColumnasEn(almacen: Almacen, visibles: readonly ColumnaInventarioId[]): void {
  try {
    almacen.setItem(CLAVE_COLUMNAS_INVENTARIO, JSON.stringify(normalizarColumnas(visibles)));
  } catch {
    // Sin almacenamiento: la preferencia vive solo en esta pestaña.
  }
}

function almacen(): Almacen | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Tolerante a SSR: sin navegador, las de por defecto. */
export function leerColumnas(): ColumnaInventarioId[] {
  const a = almacen();
  return a ? leerColumnasEn(a) : [...COLUMNAS_INVENTARIO_POR_DEFECTO];
}

export function guardarColumnas(visibles: readonly ColumnaInventarioId[]): void {
  const a = almacen();
  if (a) guardarColumnasEn(a, visibles);
}
