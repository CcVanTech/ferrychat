"use client";

import { useId, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Fila de 2 líneas que se despliega. Todo el encabezado es UN botón con
 * `aria-expanded` + `aria-controls`: tocar la fila solo muestra u oculta el
 * detalle, nunca navega. Las acciones (p. ej. «Ver pedido») van DENTRO de la
 * zona desplegada, como botones propios.
 */
export function FilaExpandible({
  miniatura, linea1, derecha, linea2, abierto, onAlternar, etiqueta, children, className, accion,
}: {
  /** Control hermano del botón de la fila (p. ej. fijar); nunca va dentro de él. */
  accion?: ReactNode;
  /** Miniatura decorativa a la izquierda (opcional). */
  miniatura?: ReactNode;
  /** Primera línea: normalmente id + chip de estado. */
  linea1: ReactNode;
  /** Valor alineado a la derecha de la primera línea (p. ej. el total). */
  derecha?: ReactNode;
  /** Segunda línea, con puntos suspensivos si no cabe; el indicador de abrir/cerrar va a su derecha. */
  linea2?: ReactNode;
  abierto: boolean;
  onAlternar: () => void;
  /** Nombre accesible completo del botón. */
  etiqueta: string;
  /** Contenido desplegable. */
  children: ReactNode;
  className?: string;
}) {
  const idDetalle = useId();
  return (
    <div className={cn("border-b border-border", className)}>
      <div className="flex items-center hover:bg-accent">
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={idDetalle}
        aria-label={etiqueta}
        onClick={onAlternar}
        className={cn(
          "flex min-h-14 min-w-0 flex-1 items-center gap-2 py-2 pl-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          accion ? "pr-1.5" : "pr-3"
        )}
      >
        {miniatura && <span className="shrink-0" aria-hidden>{miniatura}</span>}
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-1">
            <span className="flex items-center gap-1">{linea1}</span>
            {derecha != null && <span className="shrink-0 text-sm font-bold tabular-nums text-foreground">{derecha}</span>}
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className="block min-w-0 flex-1 truncate text-xs text-text-2">{linea2}</span>
            <ChevronDown
              aria-hidden
              className={cn("h-4 w-4 shrink-0 text-text-3 transition-transform", abierto && "rotate-180")}
            />
          </span>
        </span>
      </button>
      {accion && <div className="shrink-0 pr-1.5">{accion}</div>}
      </div>
      <div id={idDetalle} hidden={!abierto} className="px-4 pb-3 pt-1">{children}</div>
    </div>
  );
}
