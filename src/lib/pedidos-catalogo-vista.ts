/**
 * 083 §G — Vista de «Buscar en catálogo» (rejilla o lista): abre en Lista y recuerda la elegida.
 *
 * Preferencia de ese navegador, con clave propia (distinta de la del cajón, 082): nada viaja al
 * servidor y ningún fallo de almacenamiento rompe la pantalla. Sin valor —o con uno roto— manda la Lista.
 */

export type VistaCatalogo = "rejilla" | "lista";

export const CLAVE_VISTA_CATALOGO = "ferrychat.pedidos.catalogo-vista";

export const VISTA_CATALOGO_POR_DEFECTO: VistaCatalogo = "lista";

type Almacen = Pick<Storage, "getItem" | "setItem">;

export function normalizarVistaCatalogo(valor: unknown): VistaCatalogo {
  return valor === "rejilla" || valor === "lista" ? valor : VISTA_CATALOGO_POR_DEFECTO;
}

export function leerVistaCatalogo(almacen: Almacen | null | undefined): VistaCatalogo {
  try {
    return normalizarVistaCatalogo(almacen?.getItem(CLAVE_VISTA_CATALOGO));
  } catch {
    return VISTA_CATALOGO_POR_DEFECTO;
  }
}

export function guardarVistaCatalogo(almacen: Almacen | null | undefined, vista: VistaCatalogo): void {
  try {
    almacen?.setItem(CLAVE_VISTA_CATALOGO, vista);
  } catch {
    /* cuota o modo privado: la vista sigue valiendo en esta sesión */
  }
}

/** `window.localStorage` puede lanzar con solo tocarlo (cookies bloqueadas): en ese caso, sin almacén. */
export function almacenLocal(): Almacen | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
