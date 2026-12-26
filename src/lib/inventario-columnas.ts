/**
 * Columnas visibles de la tabla de Artículos (Inventario).
 *
 * Preferencia de ese navegador (como la vista de Pedidos, 080): clave propia,
 * nada viaja al servidor y ningún fallo de almacenamiento deja la tabla sin
 * columnas. Un valor vacío, roto o sin ninguna columna válida cae al valor
 * por defecto. Siempre queda al menos una columna visible.
 */

export const COLUMNAS_INVENTARIO = [
  { id: "vista", titulo: "Vista previa" },
  { id: "sku", titulo: "SKU" },
  { id: "producto", titulo: "Producto" },
  { id: "categoria", titulo: "Categoría" },
  { id: "promo", titulo: "Promo" },
  { id: "existencia", titulo: "Existencia" },
  { id: "minimo", titulo: "Mínimo" },
  { id: "estado", titulo: "Estado" },
  { id: "precio", titulo: "Precio sin IVA" },
  { id: "precioConIva", titulo: "Precio con IVA" },
  { id: "iva", titulo: "IVA" },
  { id: "actualizado", titulo: "Actualizado" },
] as const;

export type ColumnaInventarioId = (typeof COLUMNAS_INVENTARIO)[number]["id"];

export const CLAVE_COLUMNAS_INVENTARIO = "ferrychat-inventario-columnas";

/**
 * Columnas que llegaron después de que alguien guardara su preferencia. Una
 * preferencia guardada sin ellas no las conoce: se muestran (nadie las pudo
 * ocultar a propósito). Al volver a guardar, la preferencia ya las incluye o
 * las excluye de forma explícita.
 */
export const COLUMNAS_NUEVAS_DESDE_PREFERENCIA_ANTERIOR: readonly ColumnaInventarioId[] = ["vista", "categoria", "promo"];

/** Las que llegaron después de la versión 2 (081): «Categoría» viene visible por defecto. */
export const COLUMNAS_NUEVAS_DESDE_VERSION_2: readonly ColumnaInventarioId[] = ["categoria", "promo"];

/** 094 — una preferencia v3 (antes de Promo) no la conocía: se muestra. */
export const COLUMNAS_NUEVAS_DESDE_VERSION_3: readonly ColumnaInventarioId[] = ["promo"];

/** Formato guardado: `{ v, columnas }`. La versión 1 era una lista sin más; la 2 no conocía «Categoría»; la 3 no conocía «Promo». */
const VERSION_PREFERENCIA = 4;

/** El importe base conserva su id; el importe con IVA y la tasa arrancan ocultos. */
export const COLUMNAS_INVENTARIO_POR_DEFECTO: readonly ColumnaInventarioId[] =
  COLUMNAS_INVENTARIO.map((c) => c.id).filter((id) => id !== "iva" && id !== "precioConIva");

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
    const parsed = JSON.parse(crudo) as unknown;
    if (Array.isArray(parsed)) {
      // Preferencia anterior: sin versión. Lo que no conocía se muestra.
      const base = normalizarColumnas(parsed);
      const habiaValidas = parsed.some((v) => typeof v === "string" && IDS.has(v));
      return habiaValidas
        ? normalizarColumnas([...base, ...COLUMNAS_NUEVAS_DESDE_PREFERENCIA_ANTERIOR])
        : base;
    }
    if (typeof parsed === "object" && parsed !== null) {
      const { v, columnas } = parsed as { v?: unknown; columnas?: unknown };
      if (v === VERSION_PREFERENCIA) return normalizarColumnas(columnas);
      if (v === 3) {
        const base = normalizarColumnas(columnas);
        const habiaValidas = Array.isArray(columnas) && columnas.some((c) => typeof c === "string" && IDS.has(c));
        return habiaValidas ? normalizarColumnas([...base, ...COLUMNAS_NUEVAS_DESDE_VERSION_3]) : base;
      }
      if (v === 2) {
        // Preferencia de la versión 2: no conocía «Categoría»; se muestra.
        const base = normalizarColumnas(columnas);
        const habiaValidas = Array.isArray(columnas) && columnas.some((c) => typeof c === "string" && IDS.has(c));
        return habiaValidas ? normalizarColumnas([...base, ...COLUMNAS_NUEVAS_DESDE_VERSION_2]) : base;
      }
    }
    return [...COLUMNAS_INVENTARIO_POR_DEFECTO];
  } catch {
    return [...COLUMNAS_INVENTARIO_POR_DEFECTO];
  }
}

/** Pura (almacén inyectado). Un fallo no rompe la pantalla. */
export function guardarColumnasEn(almacen: Almacen, visibles: readonly ColumnaInventarioId[]): void {
  try {
    almacen.setItem(CLAVE_COLUMNAS_INVENTARIO, JSON.stringify({ v: VERSION_PREFERENCIA, columnas: normalizarColumnas(visibles) }));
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
