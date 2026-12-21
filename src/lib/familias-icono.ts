import { esClaveIcono } from "@/lib/inventario-iconos";

/**
 * 096 — Ícono opcional de una familia del catálogo.
 *
 * Una familia guarda en `inventory_family.icon` o bien una clave de la lista
 * cerrada de Categorías (`CLAVES_ICONO`), o bien un único emoji completo, o
 * `null` (sin ícono). Nunca texto libre, URLs ni HTML: eso lo valida Zod en la
 * API con estas funciones puras.
 */

export const LARGO_MAX_ICONO_FAMILIA = 64;

type SegmentadorGraphemes = {
  segment(input: string): Iterable<{ segment: string }>;
};

let segmentadorCache: SegmentadorGraphemes | null | undefined;

function obtenerSegmentador(): SegmentadorGraphemes | null {
  if (segmentadorCache !== undefined) return segmentadorCache;
  try {
    const IntlConSegmenter = Intl as typeof Intl & {
      Segmenter?: new (locales?: string | string[], opciones?: { granularity: "grapheme" }) => SegmentadorGraphemes;
    };
    segmentadorCache = typeof IntlConSegmenter.Segmenter === "function"
      ? new IntlConSegmenter.Segmenter("es", { granularity: "grapheme" })
      : null;
  } catch {
    segmentadorCache = null;
  }
  return segmentadorCache;
}

const ES_MARCA = /^\p{M}$/u;
const ES_MODIFICADOR_EMOJI = /^\p{Emoji_Modifier}$/u;
const ES_INDICADOR_REGIONAL = /^\p{Regional_Indicator}$/u;

function esTagEmoji(cp: string): boolean {
  const punto = cp.codePointAt(0) ?? 0;
  return punto >= 0xe0020 && punto <= 0xe007f;
}

/** Segmentación de respaldo cuando el entorno no trae `Intl.Segmenter`. */
function segmentarGraphemes(texto: string): string[] {
  const partes: string[] = [];
  let actual = "";
  let unionSiguiente = false;
  let indicadoresSeguidos = 0;
  for (const cp of Array.from(texto)) {
    if (!actual) {
      actual = cp;
      unionSiguiente = cp === "\u200D";
      indicadoresSeguidos = ES_INDICADOR_REGIONAL.test(cp) ? 1 : 0;
      continue;
    }
    const esIndicador = ES_INDICADOR_REGIONAL.test(cp);
    const extiende = unionSiguiente || cp === "\u200D" || cp === "\uFE0E" || cp === "\uFE0F"
      || cp === "\u20E3" || ES_MARCA.test(cp) || ES_MODIFICADOR_EMOJI.test(cp) || esTagEmoji(cp);
    const formaBandera = esIndicador && indicadoresSeguidos === 1;
    if (extiende || formaBandera) {
      actual += cp;
      unionSiguiente = cp === "\u200D";
      if (esIndicador) indicadoresSeguidos = 2;
      continue;
    }
    partes.push(actual);
    actual = cp;
    unionSiguiente = cp === "\u200D";
    indicadoresSeguidos = esIndicador ? 1 : 0;
  }
  if (actual) partes.push(actual);
  return partes;
}

/** Exactamente un grapheme completo, sin espacios alrededor ni controles. */
export function esGraphemeUnico(texto: string): boolean {
  if (typeof texto !== "string" || texto.length === 0 || texto.length > LARGO_MAX_ICONO_FAMILIA) return false;
  if (texto !== texto.trim()) return false;
  if (/[\p{Cc}\p{Cs}]/u.test(texto)) return false;
  const segmentador = obtenerSegmentador();
  const partes = segmentador
    ? Array.from(segmentador.segment(texto), (parte) => parte.segment)
    : segmentarGraphemes(texto);
  return partes.length === 1 && partes[0] === texto;
}

const PICTOGRAFICO = /\p{Extended_Pictographic}/u;
const BANDERA = /^\p{Regional_Indicator}{2}$/u;
const KEYCAP = /^[0-9#*]\uFE0F?\u20E3$/u;

/**
 * Un emoji aceptable: un solo grapheme pictográfico (con tonos, ZWJ o
 * variaciones), una bandera de dos indicadores o un keycap. Un texto suelto,
 * un número, HTML, una URL o dos emojis juntos no pasan.
 */
export function esEmojiFamilia(valor: unknown): valor is string {
  if (typeof valor !== "string" || !esGraphemeUnico(valor)) return false;
  if (/[<>"'&]/.test(valor)) return false;
  if (!PICTOGRAFICO.test(valor) && !BANDERA.test(valor) && !KEYCAP.test(valor)) return false;
  // Nada de letras ASCII escondidas en una secuencia (el keycap ya se validó aparte).
  if (/[A-Za-z]/.test(valor)) return false;
  return true;
}

/** Clave de la lista cerrada de Categorías o emoji aceptable. */
export function esIconoFamiliaValido(valor: unknown): valor is string {
  return esClaveIcono(valor) || esEmojiFamilia(valor);
}

export type TipoIconoFamilia = "icono" | "emoji" | null;

/** Cómo se pinta un valor guardado; desconocidos caen a `null` (fallback neutro). */
export function tipoIconoFamilia(valor: string | null | undefined): TipoIconoFamilia {
  if (esClaveIcono(valor)) return "icono";
  if (esEmojiFamilia(valor)) return "emoji";
  return null;
}

/** Deja solo valores válidos; usado al hidratar la UI y para datos viejos o raros. */
export function normalizarIconoFamilia(valor: unknown): string | null {
  return esIconoFamiliaValido(valor) ? valor : null;
}

/**
 * Texto de una opción nativa de familia: el emoji se puede anteponer al
 * nombre/ruta; un ícono de lista no cabe en `<option>` y se dibuja junto al
 * control con `IconoFamilia`.
 */
export function etiquetaOpcionFamilia(icono: string | null | undefined, etiqueta: string): string {
  return esEmojiFamilia(icono) ? `${icono} ${etiqueta}` : etiqueta;
}
