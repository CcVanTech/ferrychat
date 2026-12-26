/**
 * 119 — Vista de Contactos (Tabla | Tarjetas), preferencia de este navegador.
 *
 * Igual que la vista de Pedidos (080): clave propia, nada viaja al servidor y
 * un almacenamiento roto o un valor desconocido cae a «tabla», la vista de
 * siempre. En contenido estrecho la pantalla fuerza tarjetas por CSS sin
 * borrar la preferencia: al ensanchar vuelve la tabla si era la elegida.
 */
export type VistaContactos = "tabla" | "tarjetas";

export const CLAVE_VISTA_CONTACTOS = "ferrychat.contactos.vista";
export const VISTA_CONTACTOS_POR_DEFECTO: VistaContactos = "tabla";

export type AlmacenVista = Pick<Storage, "getItem" | "setItem">;

export function esVistaContactos(valor: unknown): valor is VistaContactos {
  return valor === "tabla" || valor === "tarjetas";
}

export function leerVistaContactosEn(
  almacen: AlmacenVista,
  clave: string = CLAVE_VISTA_CONTACTOS
): VistaContactos {
  try {
    const crudo = almacen.getItem(clave);
    return esVistaContactos(crudo) ? crudo : VISTA_CONTACTOS_POR_DEFECTO;
  } catch {
    return VISTA_CONTACTOS_POR_DEFECTO;
  }
}

export function guardarVistaContactosEn(
  almacen: AlmacenVista,
  vista: VistaContactos,
  clave: string = CLAVE_VISTA_CONTACTOS
): void {
  try {
    almacen.setItem(clave, vista);
  } catch {
    // Sin almacenamiento: la preferencia vive solo en esta pestaña.
  }
}

function almacenLocal(): AlmacenVista | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function leerVistaContactos(): VistaContactos {
  const a = almacenLocal();
  return a ? leerVistaContactosEn(a) : VISTA_CONTACTOS_POR_DEFECTO;
}

export function guardarVistaContactos(vista: VistaContactos): void {
  const a = almacenLocal();
  if (a) guardarVistaContactosEn(a, vista);
}
