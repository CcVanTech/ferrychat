import type { PriorityValue } from "@/lib/types";
import type { TonoEtapa } from "@/lib/pipeline-colores";

/**
 * 139 — Estilo del tablero «limpia»: traduce el tono de una etapa (significado
 * en `src/lib/pipeline-colores.ts`) y la prioridad a clases de Tailwind que
 * solo leen tokens del tema o `color-mix`. Nada de hex ni rgb sueltos.
 *
 * Vive aparte del componente para que las pruebas afirmen el mapeo sin montar
 * React y para no repetir el mismo `color-mix` en cada tarjeta y columna.
 */

/** El lienzo del Pipeline: blanco en claro (--bg-raised) y hueco oscuro en oscuro. */
export const SUPERFICIE_PIPELINE =
  "bg-[var(--bg-raised)] [[data-theme=dark]_&]:bg-[var(--bg-subtle)]";

/** Fondo tintado de la columna: 9 % del tono sobre la superficie de tarjeta. */
const FONDO: Record<TonoEtapa, string> = {
  neutral: "bg-[color-mix(in_srgb,var(--text-3)_9%,var(--bg-raised))]",
  brand: "bg-[color-mix(in_srgb,var(--accent)_9%,var(--bg-raised))]",
  warning: "bg-[color-mix(in_srgb,var(--warning)_9%,var(--bg-raised))]",
  success: "bg-[color-mix(in_srgb,var(--success)_9%,var(--bg-raised))]",
  danger: "bg-[color-mix(in_srgb,var(--danger)_9%,var(--bg-raised))]",
};

/** Título de la etapa: tinta de su tono, legible sobre el fondo tintado en ambos temas. */
const TITULO: Record<TonoEtapa, string> = {
  neutral: "text-text-2",
  brand: "text-brand-text",
  warning: "text-warning-text",
  success: "text-success-text",
  danger: "text-danger-text",
};

/** Borde sutil del contador circular: 38 % del tono. */
const BORDE_CONTADOR: Record<TonoEtapa, string> = {
  neutral: "border-[color-mix(in_srgb,var(--text-3)_38%,transparent)]",
  brand: "border-[color-mix(in_srgb,var(--accent)_38%,transparent)]",
  warning: "border-[color-mix(in_srgb,var(--warning)_38%,transparent)]",
  success: "border-[color-mix(in_srgb,var(--success)_38%,transparent)]",
  danger: "border-[color-mix(in_srgb,var(--danger)_38%,transparent)]",
};

/**
 * Número del contador sobre blanco (--on-color-claro): ≥ 4.5:1 en ambos temas.
 * En claro usa la tinta de estado; en oscuro el tono puro o su variante soft,
 * que son lo bastante oscuros sobre blanco.
 */
const TINTA_CONTADOR: Record<TonoEtapa, string> = {
  neutral: "text-text-2 [[data-theme=dark]_&]:text-[var(--border-strong)]",
  brand: "text-brand-text [[data-theme=dark]_&]:text-[var(--accent)]",
  warning: "text-warning-text [[data-theme=dark]_&]:text-warning-soft",
  success: "text-success-text [[data-theme=dark]_&]:text-success-soft",
  danger: "text-danger-text [[data-theme=dark]_&]:text-danger-soft",
};

export type ClasesDeTono = {
  fondo: string;
  titulo: string;
  bordeContador: string;
  tintaContador: string;
};

export function clasesDeTono(tono: TonoEtapa): ClasesDeTono {
  return {
    fondo: FONDO[tono],
    titulo: TITULO[tono],
    bordeContador: BORDE_CONTADOR[tono],
    tintaContador: TINTA_CONTADOR[tono],
  };
}

/** Punto de prioridad de la tarjeta: Alta ámbar; Media tenue; Baja gris. */
export const PUNTO_PRIORIDAD: Record<PriorityValue, string> = {
  alta: "bg-[var(--warning)]",
  media: "bg-[color-mix(in_srgb,var(--warning)_55%,transparent)]",
  baja: "bg-[var(--text-4)]",
};
