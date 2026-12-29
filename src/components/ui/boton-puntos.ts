/**
 * Botón de esquina de tarjeta («⋮», cámara): 32 px visibles, sin recuadro, y área efectiva de `--area-seleccion`
 * (≥ 44 px en pantalla) con un pseudo-elemento. Dos vecinos se separan poniendo cada uno en una ranura de ese ancho.
 */
export const CLASE_BOTON_PUNTOS =
  "relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-0 text-text-2 hover:bg-brand-soft hover:text-brand-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring before:absolute before:left-1/2 before:top-1/2 before:h-[var(--area-seleccion)] before:w-[var(--area-seleccion)] before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']";

/** Ranura del tamaño del área táctil que centra un botón de esquina. */
export const CLASE_RANURA_ESQUINA = "grid h-[var(--area-seleccion)] w-[var(--area-seleccion)] shrink-0 place-items-center";
