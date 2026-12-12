/**
 * Lógica pura del catálogo de «Nuevo pedido» y «Agregar artículos»:
 * filtrar, tope de stock, totales de la bandeja y el aviso de cambio al
 * recargar. Sin React ni red: se prueba en `tests/unit/pedidos-catalogo.test.ts`.
 */

export type ArticuloCatalogo = {
  id: string;
  sku: string;
  name: string;
  stock: number;
  unit: string;
  active: boolean;
  /** Centavos; ausente si el listado no lo trae. */
  priceMinor?: number | null;
  imageUrl?: string | null;
  category?: { id?: string | null; name?: string | null; icon: string | null } | null;
  icon?: string | null;
  imageFit?: string | null;
  imageBg?: string | null;
};

export type Renglon = { inventoryItemId: string; quantity: number };

/** Sin tildes y en minúsculas: «lamina» encuentra «Lámina». */
export function normalizarTexto(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export type CategoriaChip = { id: string; nombre: string };

/** Categorías con al menos un artículo, en orden alfabético. */
export function categoriasDe(items: ReadonlyArray<ArticuloCatalogo>): CategoriaChip[] {
  const mapa = new Map<string, string>();
  for (const i of items) {
    const id = i.category?.id;
    const nombre = i.category?.name;
    if (id && nombre && !mapa.has(id)) mapa.set(id, nombre);
  }
  return [...mapa.entries()]
    .map(([id, nombre]) => ({ id, nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Búsqueda por nombre o SKU y, opcional, una categoría. */
export function filtrarCatalogo(
  items: ReadonlyArray<ArticuloCatalogo>,
  busqueda: string,
  categoriaId: string | null
): ArticuloCatalogo[] {
  const q = normalizarTexto(busqueda.trim());
  return items.filter((i) => {
    if (categoriaId && i.category?.id !== categoriaId) return false;
    return !q || normalizarTexto(`${i.name} ${i.sku}`).includes(q);
  });
}

/** Tope de cantidad por stock: nunca menos de 0. */
export function topeDeStock(stock: number): number {
  return Math.max(0, Math.floor(stock));
}

export type ControlArticulo = "agregar" | "stepper" | "sin_stock";

/** Qué control lleva la tarjeta. Un artículo ya en el pedido siempre se puede ajustar. */
export function controlDeArticulo(stock: number, cantidadEnPedido: number): ControlArticulo {
  if (cantidadEnPedido > 0) return "stepper";
  return topeDeStock(stock) > 0 ? "agregar" : "sin_stock";
}

/** Ancho (px) desde el cual el catálogo es un diálogo; por debajo, pantalla completa. */
export const ANCHO_DIALOGO_CATALOGO = 700;

/** «pantalla» en móvil (< 700 px), «dialogo» desde 700. Un ancho inválido cuenta como móvil. */
export function modoCatalogo(anchoViewport: number): "pantalla" | "dialogo" {
  return Number.isFinite(anchoViewport) && anchoViewport >= ANCHO_DIALOGO_CATALOGO ? "dialogo" : "pantalla";
}

/**
 * Columnas de la rejilla según el ancho REAL disponible: cada tarjeta necesita
 * `minTarjeta` px para que el stepper no desborde. 2 como mínimo, 3 como máximo.
 */
export function columnasRejilla(anchoPx: number, minTarjeta = 156, hueco = 8): number {
  if (!Number.isFinite(anchoPx) || anchoPx <= 0) return 2;
  const caben = Math.floor((anchoPx + hueco) / (minTarjeta + hueco));
  return Math.min(3, Math.max(2, caben));
}

export type TotalesBandeja = { articulos: number; unidades: number; totalMinor: number; sinPrecio: boolean };

/** «N artículos · $total» de la bandeja. */
export function totalesDeBandeja(
  renglones: ReadonlyArray<Renglon>,
  catalogo: ReadonlyArray<ArticuloCatalogo>
): TotalesBandeja {
  let unidades = 0;
  let totalMinor = 0;
  let sinPrecio = false;
  for (const r of renglones) {
    unidades += r.quantity;
    const precio = catalogo.find((a) => a.id === r.inventoryItemId)?.priceMinor;
    if (precio === null || precio === undefined) sinPrecio = true;
    else totalMinor += precio * r.quantity;
  }
  return { articulos: renglones.length, unidades, totalMinor, sinPrecio };
}

export function textoResumen(t: Pick<TotalesBandeja, "articulos">, total: string | null): string {
  const n = `${t.articulos} ${t.articulos === 1 ? "artículo" : "artículos"}`;
  return total ? `${n} · ${total}` : n;
}

/** Lo que el renglón muestra hoy de un artículo del borrador. */
export type Mostrado = { name: string; priceMinor?: number | null; stock?: number | null };

export type AvisoCambio = {
  /** Estable por artículo y tipo: sirve de `key` y para descartar. */
  clave: string;
  itemId: string;
  tipo: "precio" | "stock";
  texto: string;
};

/**
 * Compara lo que el borrador muestra con el catálogo recién recargado.
 * - Precio distinto → «El precio de X cambió de $A a $B».
 * - Stock distinto → «Quedan N de X».
 * Los artículos que ya no existen o están inactivos se avisan como stock 0.
 * `dinero` formatea centavos (así la lógica no depende de la moneda).
 */
export function avisosDeCambio(
  mostrado: ReadonlyMap<string, Mostrado>,
  actual: ReadonlyArray<ArticuloCatalogo>,
  dinero: (centavos: number) => string
): AvisoCambio[] {
  const avisos: AvisoCambio[] = [];
  for (const [itemId, visto] of mostrado) {
    const hoy = actual.find((a) => a.id === itemId);
    const stockHoy = hoy && hoy.active ? hoy.stock : 0;
    if (
      hoy && visto.priceMinor !== undefined && visto.priceMinor !== null &&
      hoy.priceMinor !== undefined && hoy.priceMinor !== null && hoy.priceMinor !== visto.priceMinor
    ) {
      avisos.push({
        clave: `${itemId}:precio:${hoy.priceMinor}`, itemId, tipo: "precio",
        texto: `El precio de ${visto.name} cambió de ${dinero(visto.priceMinor)} a ${dinero(hoy.priceMinor)}`,
      });
    }
    if (visto.stock !== undefined && visto.stock !== null && stockHoy !== visto.stock) {
      avisos.push({
        clave: `${itemId}:stock:${stockHoy}`, itemId, tipo: "stock",
        texto: `Quedan ${stockHoy} de ${visto.name}`,
      });
    }
  }
  return avisos;
}

/** Cantidades acotadas al stock actual (mínimo 1 mientras el artículo exista con stock). */
export function ajustarAlStock(
  renglones: ReadonlyArray<Renglon>,
  catalogo: ReadonlyArray<ArticuloCatalogo>
): Renglon[] {
  return renglones.map((r) => {
    const a = catalogo.find((x) => x.id === r.inventoryItemId);
    if (!a) return r;
    const tope = topeDeStock(a.stock);
    return tope > 0 && r.quantity > tope ? { ...r, quantity: tope } : r;
  });
}

/** Mapa «lo que se ve hoy» a partir del catálogo cargado (para comparar luego). */
export function mostradoDesdeCatalogo(
  renglones: ReadonlyArray<Renglon>,
  catalogo: ReadonlyArray<ArticuloCatalogo>
): Map<string, Mostrado> {
  const m = new Map<string, Mostrado>();
  for (const r of renglones) {
    const a = catalogo.find((x) => x.id === r.inventoryItemId);
    if (a) m.set(a.id, { name: a.name, priceMinor: a.priceMinor, stock: a.active ? a.stock : 0 });
  }
  return m;
}

/** Cambia (o quita, con cantidad 0) un renglón; devuelve lista nueva. */
export function conCantidad(renglones: ReadonlyArray<Renglon>, itemId: string, cantidad: number): Renglon[] {
  if (cantidad <= 0) return renglones.filter((r) => r.inventoryItemId !== itemId);
  return renglones.some((r) => r.inventoryItemId === itemId)
    ? renglones.map((r) => (r.inventoryItemId === itemId ? { ...r, quantity: cantidad } : r))
    : [...renglones, { inventoryItemId: itemId, quantity: cantidad }];
}
