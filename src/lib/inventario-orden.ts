/**
 * Orden de Lista y Tarjetas de Inventario (la Tabla ordena por clic en sus
 * columnas). Preferencia de ese navegador: clave propia, nada viaja al
 * servidor y un fallo de almacenamiento no rompe la pantalla.
 */

import { compararInstante, compararNumero, compararTexto } from "@/lib/orden-listado";

export type OrdenInventario = "nombre" | "existencia" | "precio" | "actualizado";

export const OPCIONES_ORDEN: ReadonlyArray<{ valor: OrdenInventario; etiqueta: string }> = [
  { valor: "nombre", etiqueta: "Nombre A-Z" },
  { valor: "existencia", etiqueta: "Existencia (menor a mayor)" },
  { valor: "precio", etiqueta: "Precio (menor a mayor)" },
  { valor: "actualizado", etiqueta: "Actualizado reciente" },
];

/** Lo que había antes: lo más recién modificado primero. */
export const ORDEN_POR_DEFECTO: OrdenInventario = "actualizado";

export const CLAVE_ORDEN_INVENTARIO = "ferrychat.inventario.orden";

export function esOrdenInventario(valor: unknown): valor is OrdenInventario {
  return OPCIONES_ORDEN.some((o) => o.valor === valor);
}

type Ordenable = { name: string; stock: number; priceMinor: number; updatedAt: string };

/** Comparador del orden elegido; los empates se desempatan por nombre. */
export function comparadorDeOrden(orden: OrdenInventario): (a: Ordenable, b: Ordenable) => number {
  const porNombre = (a: Ordenable, b: Ordenable) => compararTexto(a.name, b.name);
  const principal: (a: Ordenable, b: Ordenable) => number =
    orden === "nombre"
      ? porNombre
      : orden === "existencia"
        ? (a, b) => compararNumero(a.stock, b.stock)
        : orden === "precio"
          ? (a, b) => compararNumero(a.priceMinor, b.priceMinor)
          : (a, b) => compararInstante(b.updatedAt, a.updatedAt);
  return (a, b) => principal(a, b) || porNombre(a, b);
}

/** Copia ordenada; no toca la lista original. */
export function ordenarArticulos<T extends Ordenable>(items: readonly T[], orden: OrdenInventario): T[] {
  return [...items].sort(comparadorDeOrden(orden));
}

type Almacen = Pick<Storage, "getItem" | "setItem">;

/** Pura (almacén inyectado). Un valor ausente o desconocido cae al de por defecto; nunca lanza. */
export function leerOrdenEn(almacen: Almacen): OrdenInventario {
  try {
    const crudo = almacen.getItem(CLAVE_ORDEN_INVENTARIO);
    return esOrdenInventario(crudo) ? crudo : ORDEN_POR_DEFECTO;
  } catch {
    return ORDEN_POR_DEFECTO;
  }
}

export function guardarOrdenEn(almacen: Almacen, orden: OrdenInventario): void {
  try {
    almacen.setItem(CLAVE_ORDEN_INVENTARIO, orden);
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

export function leerOrden(): OrdenInventario {
  const a = almacen();
  return a ? leerOrdenEn(a) : ORDEN_POR_DEFECTO;
}

export function guardarOrden(orden: OrdenInventario): void {
  const a = almacen();
  if (a) guardarOrdenEn(a, orden);
}
