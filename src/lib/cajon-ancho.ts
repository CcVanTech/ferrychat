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
/** Si el ancho real disponible no alcanza para 400 + lista de 480, el panel cede hasta 360. */
export const CAJON_ANCHO_MIN_APRETADO = 360;
export const CAJON_ANCHO_MAX = 760;
export const CAJON_CONTENIDO_MIN = 480;
/** Margen derecho del cajón (12 px) + separación con el contenido (12 px). */
export const CAJON_MARGEN = 24;
export const CAJON_PASO_TECLADO = 16;
export const CAJON_CLAVE = "ferrychat.cajon.ancho";

/**
 * `anchoDisponible` es el ancho REAL de la fila contenido+panel (sin menú
 * lateral ni márgenes del marco), no el de la ventana. `hueco` es la
 * separación entre ambas tarjetas. Si no caben la lista de 480 y el panel de
 * 400, el panel cede hasta 360 (documentado en la spec 120).
 */
export function rangoDeAnchoCajon(anchoDisponible: number, hueco: number): { min: number; max: number } {
  if (!Number.isFinite(anchoDisponible) || anchoDisponible <= 0) {
    return { min: CAJON_ANCHO_MIN, max: CAJON_ANCHO_MAX };
  }
  const h = Number.isFinite(hueco) && hueco >= 0 ? hueco : 12;
  const max = Math.min(
    CAJON_ANCHO_MAX,
    Math.max(CAJON_ANCHO_MIN_APRETADO, Math.floor(anchoDisponible - h - CAJON_CONTENIDO_MIN))
  );
  const min = Math.min(CAJON_ANCHO_MIN, max);
  return { min, max };
}

export type AlmacenDeAncho = Pick<Storage, "getItem" | "setItem">;

/** Cálculo de siempre (ventana / móvil con hueco 24): mantiene el mínimo 400. */
export function rangoDeCajon(anchoDisponible: number, hueco: number = CAJON_MARGEN): { min: number; max: number } {
  if (!Number.isFinite(anchoDisponible) || anchoDisponible <= 0) {
    return { min: CAJON_ANCHO_MIN, max: CAJON_ANCHO_MAX };
  }
  const h = Number.isFinite(hueco) && hueco >= 0 ? hueco : CAJON_MARGEN;
  const max = Math.min(
    CAJON_ANCHO_MAX,
    Math.max(CAJON_ANCHO_MIN, Math.floor(anchoDisponible - h - CAJON_CONTENIDO_MIN))
  );
  return { min: CAJON_ANCHO_MIN, max };
}

export function limitarAnchoCajon(ancho: number, anchoDisponible: number, hueco: number = CAJON_MARGEN): number {
  const { min, max } = rangoDeCajon(anchoDisponible, hueco);
  if (!Number.isFinite(ancho)) return Math.min(max, Math.max(min, CAJON_ANCHO_INICIAL));
  return Math.min(max, Math.max(min, Math.round(ancho)));
}

/** Variante de escritorio: si no caben ambos, el panel cede hasta 360. */
export function limitarAnchoCajonApretado(ancho: number, anchoDisponible: number, hueco: number = 12): number {
  const { min, max } = rangoDeAnchoCajon(anchoDisponible, hueco);
  if (!Number.isFinite(ancho)) return Math.min(max, Math.max(min, CAJON_ANCHO_INICIAL));
  return Math.min(max, Math.max(min, Math.round(ancho)));
}

export function anchoEfectivoDeCajonApretado(
  crudo: string | null,
  anchoDisponible: number,
  hueco: number = 12
): number {
  return limitarAnchoCajonApretado(parsearAnchoGuardado(crudo) ?? CAJON_ANCHO_INICIAL, anchoDisponible, hueco);
}

export function anchoEfectivoDeCajonEnApretado(
  almacen: AlmacenDeAncho,
  anchoDisponible: number,
  hueco: number = 12
): number {
  let crudo: string | null = null;
  try { crudo = almacen.getItem(CAJON_CLAVE); } catch { crudo = null; }
  return anchoEfectivoDeCajonApretado(crudo, anchoDisponible, hueco);
}

export function moverCajonConTeclaApretado(
  actual: number,
  tecla: string,
  anchoDisponible: number,
  hueco: number = 12
): number | null {
  const { min, max } = rangoDeAnchoCajon(anchoDisponible, hueco);
  switch (tecla) {
    case "ArrowLeft": return limitarAnchoCajonApretado(actual + CAJON_PASO_TECLADO, anchoDisponible, hueco);
    case "ArrowRight": return limitarAnchoCajonApretado(actual - CAJON_PASO_TECLADO, anchoDisponible, hueco);
    case "Home": return max < CAJON_ANCHO_MIN ? max : CAJON_ANCHO_MIN;
    case "End": return Math.max(min, Math.min(max, CAJON_ANCHO_MAX));
    default: return null;
  }
}

export function anchoAlArrastrarApretado(
  inicio: number,
  dx: number,
  anchoDisponible: number,
  hueco: number = 12
): number {
  return limitarAnchoCajonApretado(inicio - dx, anchoDisponible, hueco);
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
export function anchoEfectivoDeCajon(
  crudo: string | null,
  anchoDisponible: number,
  hueco: number = CAJON_MARGEN
): number {
  return limitarAnchoCajon(parsearAnchoGuardado(crudo) ?? CAJON_ANCHO_INICIAL, anchoDisponible, hueco);
}

export function anchoEfectivoDeCajonEn(
  almacen: AlmacenDeAncho,
  anchoDisponible: number,
  hueco: number = CAJON_MARGEN
): number {
  let crudo: string | null = null;
  try {
    crudo = almacen.getItem(CAJON_CLAVE);
  } catch {
    crudo = null;
  }
  return anchoEfectivoDeCajon(crudo, anchoDisponible, hueco);
}

/** Cuánto se aparta el contenido de detrás (ancho del panel + margen). */
export function desplazamientoDeCajon(ancho: number): number {
  return Math.round(ancho) + CAJON_MARGEN;
}

/** Teclas del divisor: ← ensancha (mueve el divisor a la izquierda), → estrecha. */
export function moverCajonConTecla(
  actual: number,
  tecla: string,
  anchoDisponible: number,
  hueco: number = CAJON_MARGEN
): number | null {
  const { min, max } = rangoDeAnchoCajon(anchoDisponible, hueco);
  switch (tecla) {
    case "ArrowLeft": return limitarAnchoCajon(actual + CAJON_PASO_TECLADO, anchoDisponible, hueco);
    case "ArrowRight": return limitarAnchoCajon(actual - CAJON_PASO_TECLADO, anchoDisponible, hueco);
    case "Home": return max < CAJON_ANCHO_MIN ? max : CAJON_ANCHO_MIN;
    case "End": return Math.max(min, Math.min(max, CAJON_ANCHO_MAX));
    default: return null;
  }
}

/** Ancho resultante de arrastrar desde `inicio` un puntero que se movió `dx` px (izquierda = más ancho). */
export function anchoAlArrastrar(
  inicio: number,
  dx: number,
  anchoDisponible: number,
  hueco: number = CAJON_MARGEN
): number {
  return limitarAnchoCajon(inicio - dx, anchoDisponible, hueco);
}
