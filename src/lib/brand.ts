/**
 * Las marcas de los productos que dibujamos: FerryChat (el nombre por defecto,
 * el logo 5T-3) y Vocero (la "v" de vocerocrm.com, la marca de origen).
 *
 * Vive aquí, sin React, porque la usan dos mundos: los componentes (el trazo
 * del panel lateral y del login) y el servidor (el favicon generado que se
 * sirve como texto, y el icono PNG de la app instalada). Tener el dibujo en
 * un solo sitio es lo que garantiza que la pestaña, la barra lateral y el
 * icono instalado enseñen la MISMA marca.
 */

/** Qué marca dibujada le toca a un nombre de instancia. `null` = ninguna. */
export type MarcaDelProducto = "ferrychat" | "vocero";

/**
 * Pura: el nombre dice qué marca dibujar. Sin distinguir mayúsculas ni espacios
 * alrededor (como hace `isVoceroName`). Cualquier otro nombre devuelve `null` y
 * se pinta con su inicial: una agencia que rebautizó el CRM para su cliente no
 * debe ver el logo de otro producto en su barra lateral ni en su pestaña.
 *
 * Esta función NO mira si hay logo subido: eso lo decide quien llama, porque un
 * logo subido gana siempre.
 */
export function marcaDelProducto(name: string): MarcaDelProducto | null {
  const limpio = name.trim().toLowerCase();
  if (limpio === "ferrychat") return "ferrychat";
  if (limpio === "vocero") return "vocero";
  return null;
}

// ─── FerryChat · logo 5T-3 ────────────────────────────────────────────────
//
// Casco-burbuja con triángulo de vela y colita pegada. Es UN solo color: el
// dibujo entero se pinta con `currentColor` (o con el color que se pase), así
// hereda el acento white-label. Todo el dibujo vive en un viewBox de 64 × 64.
//
// Los tres puntos del casco son HUECOS reales (se ve lo que hay detrás), no
// círculos pintados con el color del fondo: así la marca funciona igual sobre
// blanco, sobre la barra oscura y sobre el mosaico del acento.

/** Viewbox del logo FerryChat: el dibujo cabe en 64 × 64. */
export const FERRYCHAT_MARK_VIEWBOX = "0 0 64 64";

/**
 * Casco + tres puntos. Los puntos van en el mismo `d` y se pintan con
 * `fill-rule="evenodd"`: están dentro del casco, así que cada uno sale como un
 * agujero.
 */
export const FERRYCHAT_MARK_HULL =
  "M6 24H58A26 26 0 0 1 6 24Z " +
  "M19.5 38a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z " +
  "M29 38a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z " +
  "M38.5 38a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z";

/** Colita pegada al casco, abajo a la izquierda. Trazo de 4. */
export const FERRYCHAT_MARK_TAIL = "M11.78 35.26L8.08 50.8L22.88 44.14Z";

/** Triángulo de vela sobre el casco (puntos del polígono). Trazo de 5. */
export const FERRYCHAT_MARK_SAIL = "32,5.5 24,17.5 40,17.5";

/**
 * Lo que va dentro de un `<svg>` con viewBox 64: el grupo desplazado 3 unidades
 * en y (así lo dibujó la 5T-3). `color` puede ser `currentColor`.
 */
export function ferryChatMarkInner(color: string): string {
  return (
    `<g transform="translate(0 3)" fill="${color}" stroke="${color}" ` +
    `stroke-width="5" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="${FERRYCHAT_MARK_HULL}" fill-rule="evenodd" stroke="none"/>` +
    `<path d="${FERRYCHAT_MARK_TAIL}" stroke-width="4"/>` +
    `<polygon points="${FERRYCHAT_MARK_SAIL}"/>` +
    `</g>`
  );
}

/** El logo FerryChat como `<svg>` completo en texto. */
export function ferryChatMarkSvg(color: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FERRYCHAT_MARK_VIEWBOX}" ` +
    `width="64" height="64" fill="none">${ferryChatMarkInner(color)}</svg>`
  );
}

// ─── Vocero · la "v" de vocerocrm.com ─────────────────────────────────────

/**
 * El trazo de la "v" caligráfica con remate cian de vocerocrm.com.
 * El cuerpo se pinta con `currentColor` (así hereda el acento white-label); el
 * remate es una constante de marca y NO se recalcula con el acento.
 */

/** Cuerpo de la "v": se pinta con el color del contexto. */
export const BRAND_MARK_BODY =
  "M4 5c2 8 5 14.5 7.8 14.7 2.3.2 3.7-4.1 4.7-8.2";

/** Remate corto, siempre cian. */
export const BRAND_MARK_TAIL = "M16.5 11.5c.8-3 2-5.5 4-6.1";

export const BRAND_MARK_STROKE = 3.4;

/** Cian sobre fondos claros (texto azul al lado). */
export const BRAND_CYAN = "#00c6f5";

/** Cian sobre el mosaico azul: un punto más claro para que no se hunda. */
export const BRAND_CYAN_ON_TILE = "#3fdcff";

/**
 * ¿Esta instancia se llama Vocero? Se conserva para quien pregunta solo por la
 * "v"; la elección completa (FerryChat, Vocero o inicial) es `marcaDelProducto`.
 */
export function isVoceroName(name: string): boolean {
  return marcaDelProducto(name) === "vocero";
}
