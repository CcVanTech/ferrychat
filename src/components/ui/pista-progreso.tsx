import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export type PasoProgreso = { id: string; etiqueta: string };

/** Posición del paso actual; -1 si no está. */
export function indicePaso(pasos: ReadonlyArray<PasoProgreso>, actual: string): number {
  return pasos.findIndex((p) => p.id === actual);
}

/**
 * Pista de progreso como stepper de puntos (maqueta): círculos de 12 px
 * unidos por una línea de 2 px y la etiqueta de 12 px debajo. El paso actual
 * va destacado y lleva `aria-current="step"`; los anteriores se leen como
 * «completado». Con `cancelado` ningún paso es el actual y la pista se
 * sustituye por el estado «Cancelado» (icono + texto).
 */
export function PistaProgreso({
  pasos, actual, cancelado = false, etiqueta, className,
}: {
  pasos: ReadonlyArray<PasoProgreso>;
  actual: string;
  cancelado?: boolean;
  /** Nombre accesible de la lista. */
  etiqueta: string;
  className?: string;
}) {
  if (cancelado) {
    return (
      <ol aria-label={etiqueta} className={className}>
        <li className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-danger-soft bg-danger-tint px-3 text-[13px] font-semibold text-danger-text">
          <X className="h-4 w-4" aria-hidden />
          Cancelado
        </li>
      </ol>
    );
  }
  const i = indicePaso(pasos, actual);
  return (
    <ol
      aria-label={etiqueta}
      style={{ gridTemplateColumns: `repeat(${pasos.length}, minmax(0, 1fr))` }}
      className={cn("grid", className)}
    >
      {pasos.map((p, n) => {
        const esActual = n === i;
        const hecho = n < i;
        return (
          <li
            key={p.id}
            aria-current={esActual ? "step" : undefined}
            className={cn(
              "relative flex flex-col items-center gap-1 text-center text-xs",
              // Línea de 2 px hacia el paso anterior; encendida hasta el paso actual.
              "before:absolute before:right-1/2 before:top-[5px] before:h-0.5 before:w-full before:rounded-full before:content-[''] first:before:hidden",
              n <= i ? "before:bg-brand-ink" : "before:bg-border-strong",
              esActual ? "font-bold text-foreground" : "font-medium text-text-2"
            )}
          >
            <span
              aria-hidden
              className={cn(
                "relative z-10 block h-3 w-3 rounded-full border-2 bg-background",
                esActual && "border-brand-ink bg-brand-ink ring-[3px] ring-brand-tint",
                hecho && "border-primary bg-primary",
                !esActual && !hecho && "border-input"
              )}
            />
            <span className="max-w-full truncate">{p.etiqueta}</span>
            {hecho && <span className="sr-only">(completado)</span>}
            {esActual && <span className="sr-only">(paso actual, {n + 1} de {pasos.length})</span>}
          </li>
        );
      })}
    </ol>
  );
}
