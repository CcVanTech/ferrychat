/**
 * 080 — Cómo se ve el listado de Pedidos: lista o tabla.
 *
 * Preferencia de ese navegador, como los borradores (051) y la apariencia:
 * clave propia, nada viaja al servidor y ningún fallo de almacenamiento puede
 * dejar la pantalla sin listado. Sin valor guardado —o con uno roto— manda la
 * lista, que es la vista de siempre.
 */

export type VistaPedidos = "lista" | "tabla";

export const CLAVE_VISTA_PEDIDOS = "ferrychat.pedidos.vista";

export type PantallaConVista = "pedidos" | "inventario";

/** Una preferencia por pantalla: la de Pedidos conserva su clave de siempre. */
export function claveVista(pantalla: PantallaConVista): string {
  return `ferrychat.${pantalla}.vista`;
}

export type Almacen = Pick<Storage, "getItem" | "setItem">;

export function esVistaPedidos(valor: unknown): valor is VistaPedidos {
  return valor === "lista" || valor === "tabla";
}

/** Pura (almacén inyectado): la vista guardada, o «lista». Nunca lanza. */
export function leerVistaEn(
  almacen: Almacen,
  clave: string = CLAVE_VISTA_PEDIDOS
): VistaPedidos {
  try {
    const crudo = almacen.getItem(clave);
    return esVistaPedidos(crudo) ? crudo : "lista";
  } catch {
    return "lista";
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

/** Tolerante a SSR: durante el render del servidor siempre es «lista». */
export function leerVistaPedidos(
  pantalla: PantallaConVista = "pedidos"
): VistaPedidos {
  const a = almacen();
  return a ? leerVistaEn(a, claveVista(pantalla)) : "lista";
}

export function guardarVistaPedidos(
  vista: VistaPedidos,
  pantalla: PantallaConVista = "pedidos"
): void {
  const a = almacen();
  if (a) guardarVistaEn(a, vista, claveVista(pantalla));
}
