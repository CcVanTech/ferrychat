import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Chip de estado: texto pequeño con un punto de color. El aspecto base es el
 * del chip de etapa de la Bandeja; los tonos solo cambian borde, texto y punto.
 * Con `puntoColor` se pinta un color dinámico (p. ej. la etapa del pipeline)
 * conservando el resto del chip.
 */

export type TonoStatus = "neutral" | "success" | "warning" | "danger" | "info";

const TONOS: Record<TonoStatus, { caja: string; punto: string }> = {
  neutral: { caja: "border-border-strong text-text-2", punto: "bg-text-3" },
  success: { caja: "border-success-soft text-success-text", punto: "bg-success" },
  warning: { caja: "border-warning-soft text-warning-text", punto: "bg-warning" },
  danger: { caja: "border-danger-soft text-danger-text", punto: "bg-danger" },
  info: { caja: "border-info-soft text-info-text", punto: "bg-info" },
};

export function StatusChip({
  tono = "neutral",
  puntoColor,
  className,
  children,
}: {
  tono?: TonoStatus;
  /** Color CSS del punto; si falta, usa el del tono. */
  puntoColor?: string;
  className?: string;
  children: ReactNode;
}) {
  const estilo = TONOS[tono];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-chip px-2 py-0.5 text-[11px] font-medium",
        estilo.caja,
        className
      )}
    >
      <span
        aria-hidden
        className={cn("h-[7px] w-[7px] shrink-0 rounded-full", !puntoColor && estilo.punto)}
        style={puntoColor ? { backgroundColor: puntoColor } : undefined}
      />
      {children}
    </span>
  );
}
