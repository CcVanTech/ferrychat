/**
 * Vista previa de un artículo sin foto: iniciales sobre un mosaico de color
 * estable. Puro: el mismo nombre da siempre las mismas iniciales y la misma
 * paleta (el color no depende de mayúsculas, acentos ni espacios sobrantes).
 *
 * Las seis paletas son pares `tint` + `text` de los tokens del tema; sus
 * contrastes medidos son ≥ 4.8:1 en claro y oscuro (AA para texto normal).
 * Se evitan las variantes `soft`, que en oscuro bajan de 4.5:1.
 */

export const PALETAS_MONOGRAMA = [
  "brand",
  "info",
  "success",
  "warning",
  "danger",
  "neutral",
] as const;

export type PaletaMonograma = (typeof PALETAS_MONOGRAMA)[number];

/** Clases completas (Tailwind las ve en el código fuente). */
export const CLASES_PALETA: Record<PaletaMonograma, string> = {
  brand: "bg-brand-tint text-brand-text border-brand-soft",
  info: "bg-info-tint text-info-text border-info-soft",
  success: "bg-success-tint text-success-text border-success-soft",
  warning: "bg-warning-tint text-warning-text border-warning-soft",
  danger: "bg-danger-tint text-danger-text border-danger-soft",
  neutral: "bg-secondary text-text-2 border-border",
};

/** Sin acentos, en minúsculas y con los espacios colapsados: la base del hash. */
function claveDeNombre(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** FNV-1a de 32 bits: simple, estable y sin dependencias. */
export function hashNombre(nombre: string): number {
  let h = 0x811c9dc5;
  for (const c of claveDeNombre(nombre)) {
    h ^= c.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function paletaDe(nombre: string): PaletaMonograma {
  return PALETAS_MONOGRAMA[hashNombre(nombre) % PALETAS_MONOGRAMA.length]!;
}

const EMPIEZA_CON_LETRA_O_NUMERO = /^[\p{L}\p{N}]/u;

function primerCaracter(palabra: string): string {
  return Array.from(palabra)[0] ?? "";
}

/**
 * Una o dos letras en mayúsculas, con su acento («Álvaro Pérez» → «ÁP»).
 * Dos o más palabras: la inicial de las dos primeras; una sola: sus dos primeras
 * letras. Lo que no empieza con letra o número (emojis, «-», «&») se salta.
 * Sin nada utilizable devuelve «#».
 */
export function inicialesDe(nombre: string): string {
  const palabras = nombre
    .trim()
    .split(/\s+/)
    .filter((p) => EMPIEZA_CON_LETRA_O_NUMERO.test(p));
  const mayus = (t: string) => t.toLocaleUpperCase("es");
  if (palabras.length === 0) return "#";
  if (palabras.length === 1) {
    const letras = Array.from(palabras[0]!).filter((c) => /[\p{L}\p{N}]/u.test(c));
    return mayus(letras.slice(0, 2).join(""));
  }
  return mayus(primerCaracter(palabras[0]!) + primerCaracter(palabras[1]!));
}
