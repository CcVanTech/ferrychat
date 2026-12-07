/**
 * 081 (F3c) — Color libre de fondo de un artículo (`#rrggbb` en minúsculas).
 * Puro: formato, luminancia y contraste WCAG para elegir un texto legible
 * (claro u oscuro) encima. Los dos tonos son los tokens `--on-color-claro` y
 * `--on-color-oscuro` de `globals.css` (una prueba exige que coincidan): blanco
 * y negro puros, los únicos que garantizan ≥ 4.5:1 sobre cualquier color.
 */

/** Valor guardado: `#` + 6 dígitos hexadecimales en minúsculas. */
export const FONDO_HEX_RE = /^#[0-9a-f]{6}$/;

/** Con qué color arranca el selector cuando se elige «Color libre» por primera vez. */
export const COLOR_LIBRE_SUGERIDO = "#e2e8f0";

export const TONOS_SOBRE_COLOR = {
  claro: { hex: "#ffffff", variable: "var(--on-color-claro)" },
  oscuro: { hex: "#000000", variable: "var(--on-color-oscuro)" },
} as const;

export function esFondoHex(valor: unknown): valor is `#${string}` {
  return typeof valor === "string" && FONDO_HEX_RE.test(valor);
}

/**
 * Lo que escribe una persona (`#A1b2C3`, `a1b2c3`, `#abc`) → `#rrggbb` en
 * minúsculas, o `null` si no es un color hexadecimal de 3 o 6 dígitos.
 */
export function normalizarHex(crudo: string): `#${string}` | null {
  const t = crudo.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(t)) return `#${t[0]}${t[0]}${t[1]}${t[1]}${t[2]}${t[2]}`;
  if (/^[0-9a-f]{6}$/.test(t)) return `#${t}`;
  return null;
}

/** Luminancia relativa WCAG de un `#rrggbb` (0 = negro, 1 = blanco). */
export function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
}

/** Razón de contraste WCAG entre dos `#rrggbb` (1 a 21). */
export function contraste(a: string, b: string): number {
  const la = luminancia(a);
  const lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export type TonoSobreColor = { tono: "claro" | "oscuro"; variable: string; razon: number };

/** El tono (claro u oscuro) con más contraste sobre `fondo`; nunca baja de 4.5:1. */
export function tonoSobreColor(fondo: string): TonoSobreColor {
  const claro = contraste(fondo, TONOS_SOBRE_COLOR.claro.hex);
  const oscuro = contraste(fondo, TONOS_SOBRE_COLOR.oscuro.hex);
  return claro > oscuro
    ? { tono: "claro", variable: TONOS_SOBRE_COLOR.claro.variable, razon: claro }
    : { tono: "oscuro", variable: TONOS_SOBRE_COLOR.oscuro.variable, razon: oscuro };
}

/** Estilo en línea de un fondo libre: el color de la persona y el texto legible encima. */
export function estiloDeFondoLibre(hex: string): { backgroundColor: string; color: string } {
  return { backgroundColor: hex, color: tonoSobreColor(hex).variable };
}
