import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Chip: texto pequeño con una marca (punto de color, icono o ninguna). El aspecto
 * base es el del chip de etapa de la Bandeja; los tonos solo cambian borde, texto y punto.
 * Con `puntoColor` se pinta un color dinámico (p. ej. la etapa del pipeline)
 * conservando el resto del chip.
 */

export type TonoChip = "neutral" | "success" | "warning" | "danger" | "info";

const TONOS: Record<TonoChip, { caja: string; punto: string }> = {
  neutral: { caja: "border-border-strong text-text-2", punto: "bg-text-3" },
  success: { caja: "border-success-soft text-success-text", punto: "bg-success" },
  warning: { caja: "border-warning-soft text-warning-text", punto: "bg-warning" },
  danger: { caja: "border-danger-soft text-danger-text", punto: "bg-danger" },
  info: { caja: "border-info-soft text-info-text", punto: "bg-info" },
};

/** Cómo se marca el chip: punto de color, icono (más grande, 24 px de alto) o nada. */
export type MarcaChip = "punto" | "icono" | "ninguna";

export function Chip({
  tono = "neutral",
  marca = "punto",
  icono: Icono,
  puntoColor,
  className,
  children,
}: {
  tono?: TonoChip;
  /** Marca visual. Con `"icono"` hay que pasar `icono`; si falta, no se pinta marca. */
  marca?: MarcaChip;
  icono?: LucideIcon;
  /** Color CSS del punto; si falta, usa el del tono. Solo con `marca="punto"`. */
  puntoColor?: string;
  className?: string;
  children: ReactNode;
}) {
  const estilo = TONOS[tono];
  const conIcono = marca === "icono";
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border bg-chip",
        conIcono
          ? "h-6 shrink-0 gap-1 px-2.5 text-[13px] font-semibold leading-none"
          : "gap-1.5 px-2 py-0.5 text-[11px] font-medium",
        estilo.caja,
        className
      )}
    >
      {marca === "punto" && (
        <span
          aria-hidden
          className={cn("h-[7px] w-[7px] shrink-0 rounded-full", !puntoColor && estilo.punto)}
          style={puntoColor ? { backgroundColor: puntoColor } : undefined}
        />
      )}
      {conIcono && Icono && <Icono className="h-4 w-4 shrink-0" aria-hidden />}
      {conIcono ? <span>{children}</span> : children}
    </span>
  );
}
