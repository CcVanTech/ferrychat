/**
 * 080 — Cómo se ve el listado de Pedidos: lista o tabla.
 *
 * Preferencia de ese navegador, como los borradores (051) y la apariencia:
 * clave propia, nada viaja al servidor y ningún fallo de almacenamiento puede
 * dejar la pantalla sin listado. Sin valor guardado —o con uno roto— manda la
 * lista, que es la vista de siempre.
 */

import {
  FILTRO_FECHA_TODAS,
  normalizarFiltroFecha,
  type FiltroFecha,
} from "@/lib/filtro-fechas";

export type VistaPedidos = "lista" | "tabla" | "tarjetas";

export const CLAVE_VISTA_PEDIDOS = "ferrychat.pedidos.vista";

export type PantallaConVista = "pedidos" | "inventario" | "movimientos" | "envios";

/** Una preferencia por pantalla: la de Pedidos conserva su clave de siempre. */
export function claveVista(pantalla: PantallaConVista): string {
  return `ferrychat.${pantalla}.vista`;
}

/** El filtro por fecha de una pantalla (misma tolerancia que la vista). */
export function claveFiltroFecha(pantalla: PantallaConVista): string {
  return `ferrychat.${pantalla}.fecha`;
}

/**
 * La vista de una pantalla sin preferencia guardada. Inventario y Envíos abren
 * en tarjetas; Pedidos y Movimientos conservan la lista de siempre.
 */
export function vistaPorDefecto(pantalla: PantallaConVista): VistaPedidos {
  return pantalla === "inventario" || pantalla === "envios" ? "tarjetas" : "lista";
}

export type Almacen = Pick<Storage, "getItem" | "setItem">;

export function esVistaPedidos(valor: unknown): valor is VistaPedidos {
  return valor === "lista" || valor === "tabla" || valor === "tarjetas";
}

/**
 * Una pantalla sin vista de tarjetas no puede usar la preferencia guardada
 * «tarjetas»: cae a la lista (el valor de siempre). El resto pasa tal cual.
 */
export function vistaPermitida(
  vista: VistaPedidos,
  permiteTarjetas: boolean
): VistaPedidos {
  return vista === "tarjetas" && !permiteTarjetas ? "lista" : vista;
}

/** Pura (almacén inyectado): la vista guardada, o «lista». Nunca lanza. */
export function leerVistaEn(
  almacen: Almacen,
  clave: string = CLAVE_VISTA_PEDIDOS,
  porDefecto: VistaPedidos = "lista"
): VistaPedidos {
  try {
    const crudo = almacen.getItem(clave);
    return esVistaPedidos(crudo) ? crudo : porDefecto;
  } catch {
    return porDefecto;
  }
}

/** Pura (almacén inyectado): guarda la vista; un fallo no rompe nada. */
export function guardarVistaEn(
  almacen: Almacen,
  vista: VistaPedidos,
  clave: string = CLAVE_VISTA_PEDIDOS
): void {
  try {
    almacen.setItem(clave, vista);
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

/** Tolerante a SSR: sin navegador, la vista por defecto de la pantalla. */
export function leerVistaPedidos(
  pantalla: PantallaConVista = "pedidos"
): VistaPedidos {
  const a = almacen();
  const porDefecto = vistaPorDefecto(pantalla);
  return a ? leerVistaEn(a, claveVista(pantalla), porDefecto) : porDefecto;
}

export function guardarVistaPedidos(
  vista: VistaPedidos,
  pantalla: PantallaConVista = "pedidos"
): void {
  const a = almacen();
  if (a) guardarVistaEn(a, vista, claveVista(pantalla));
}

/**
 * Pura (almacén inyectado): el filtro de fecha guardado como JSON. Un valor
 * vacío, roto o de otra forma cae a «todas»; nunca lanza.
 */
export function leerFiltroFechaEn(
  a: Almacen,
  clave: string = claveFiltroFecha("pedidos")
): FiltroFecha {
  try {
    const crudo = a.getItem(clave);
    if (!crudo) return FILTRO_FECHA_TODAS;
    return normalizarFiltroFecha(JSON.parse(crudo) as unknown);
  } catch {
    return FILTRO_FECHA_TODAS;
  }
}

/** Pura (almacén inyectado): guarda el filtro; un fallo no rompe la pantalla. */
export function guardarFiltroFechaEn(
  a: Almacen,
  filtro: FiltroFecha,
  clave: string = claveFiltroFecha("pedidos")
): void {
  try {
    a.setItem(clave, JSON.stringify(filtro));
  } catch {
    // Sin almacenamiento: el filtro vive solo en esta pestaña.
  }
}

/** Tolerante a SSR: sin navegador, «todas». */
export function leerFiltroFecha(pantalla: PantallaConVista = "pedidos"): FiltroFecha {
  const a = almacen();
  return a ? leerFiltroFechaEn(a, claveFiltroFecha(pantalla)) : FILTRO_FECHA_TODAS;
}

export function guardarFiltroFecha(
  filtro: FiltroFecha,
  pantalla: PantallaConVista = "pedidos"
): void {
  const a = almacen();
  if (a) guardarFiltroFechaEn(a, filtro, claveFiltroFecha(pantalla));
}
