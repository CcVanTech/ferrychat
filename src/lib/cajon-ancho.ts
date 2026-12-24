/**
 * 119 — Ancho ajustable del cajón de detalle (compartido por Contactos,
 * Pedidos e Inventario).
 *
 * Puro: límites según la ventana, valor guardado tolerante y pasos de
 * teclado. El panel mide entre 400 y 760 px; siempre deja al menos 480 px
 * para el contenido de detrás (aquí van los 12 px de margen derecho del cajón
 * y los 12 px de separación con el contenido). Si no caben ambos, manda el
 * límite del contenido y el mínimo queda en 400.
 */

export const CAJON_ANCHO_INICIAL = 480;
export const CAJON_ANCHO_MIN = 400;
export const CAJON_ANCHO_MAX = 760;
export const CAJON_CONTENIDO_MIN = 480;
/** Margen derecho del cajón (12 px) + separación con el contenido (12 px). */
export const CAJON_MARGEN = 24;
export const CAJON_PASO_TECLADO = 16;
export const CAJON_CLAVE = "ferrychat.cajon.ancho";

export type AlmacenDeAncho = Pick<Storage, "getItem" | "setItem">;

export function rangoDeCajon(anchoVentana: number): { min: number; max: number } {
  if (!Number.isFinite(anchoVentana) || anchoVentana <= 0) {
    return { min: CAJON_ANCHO_MIN, max: CAJON_ANCHO_MAX };
  }
  const max = Math.min(CAJON_ANCHO_MAX, Math.max(CAJON_ANCHO_MIN, Math.floor(anchoVentana - CAJON_MARGEN - CAJON_CONTENIDO_MIN)));
  return { min: CAJON_ANCHO_MIN, max: Math.max(CAJON_ANCHO_MIN, max) };
}

export function limitarAnchoCajon(ancho: number, anchoVentana: number): number {
  const { min, max } = rangoDeCajon(anchoVentana);
  if (!Number.isFinite(ancho)) return Math.min(max, Math.max(min, CAJON_ANCHO_INICIAL));
  return Math.min(max, Math.max(min, Math.round(ancho)));
}

/** Lee el valor guardado como número; null si no hay o no es un entero positivo razonable. */
export function parsearAnchoGuardado(crudo: string | null): number | null {
  if (crudo === null || crudo.trim() === "") return null;
  const valor = Number(crudo);
  if (!Number.isFinite(valor) || valor <= 0 || !Number.isInteger(valor)) return null;
  return valor;
}

export function leerAnchoCajonEn(
  almacen: AlmacenDeAncho,
  clave: string = CAJON_CLAVE
): number {
  try {
    const leido = parsearAnchoGuardado(almacen.getItem(clave));
    return leido ?? CAJON_ANCHO_INICIAL;
  } catch {
    return CAJON_ANCHO_INICIAL;
  }
}

export function guardarAnchoCajonEn(
  almacen: AlmacenDeAncho,
  ancho: number,
  clave: string = CAJON_CLAVE
): void {
  try {
    almacen.setItem(clave, String(Math.round(ancho)));
  } catch {
    // Sin almacenamiento: el ancho vive solo en esta pestaña.
  }
}


/**
 * Ancho efectivo para esta ventana: el recorte por espacio disponible es solo
 * de presentación y NUNCA se guarda. Un valor inválido se descarta (cae a 480)
 * sin reescribirlo; uno fuera de 400–760 se limita aquí al leerlo.
 */
export function anchoEfectivoDeCajon(crudo: string | null, anchoVentana: number): number {
  return limitarAnchoCajon(parsearAnchoGuardado(crudo) ?? CAJON_ANCHO_INICIAL, anchoVentana);
}

export function anchoEfectivoDeCajonEn(
  almacen: AlmacenDeAncho,
  anchoVentana: number
): number {
  let crudo: string | null = null;
  try {
    crudo = almacen.getItem(CAJON_CLAVE);
  } catch {
    crudo = null;
  }
  return anchoEfectivoDeCajon(crudo, anchoVentana);
}

/** Cuánto se aparta el contenido de detrás (ancho del panel + margen). */
export function desplazamientoDeCajon(ancho: number): number {
  return Math.round(ancho) + CAJON_MARGEN;
}

/** Teclas del divisor: ← ensancha (mueve el divisor a la izquierda), → estrecha. */
export function moverCajonConTecla(
  actual: number,
  tecla: string,
  anchoVentana: number
): number | null {
  const { min, max } = rangoDeCajon(anchoVentana);
  switch (tecla) {
    case "ArrowLeft": return limitarAnchoCajon(actual + CAJON_PASO_TECLADO, anchoVentana);
    case "ArrowRight": return limitarAnchoCajon(actual - CAJON_PASO_TECLADO, anchoVentana);
    case "Home": return Math.max(min, Math.min(max, CAJON_ANCHO_MIN));
    case "End": return Math.max(min, Math.min(max, CAJON_ANCHO_MAX));
    default: return null;
  }
}

/** Ancho resultante de arrastrar desde `inicio` un puntero que se movió `dx` px (izquierda = más ancho). */
export function anchoAlArrastrar(inicio: number, dx: number, anchoVentana: number): number {
  return limitarAnchoCajon(inicio - dx, anchoVentana);
}
