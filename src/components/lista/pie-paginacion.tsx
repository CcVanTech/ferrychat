"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { numerosDePagina } from "@/lib/movimientos-pagina";

/**
 * 080 — Pie de paginación compartido por los listados (Pedidos, Inventario y
 * Movimientos).
 *
 * Siempre enseña el total y «Página X de Y», incluso con una sola página; solo
 * esconde la navegación cuando no hay a dónde ir. Quien lo coloca decide si va
 * pegado al fondo de un contenedor con scroll (`sticky bottom-0`) o fijo al pie
 * del armazón (`shrink-0`), pasando la clase por `className`.
 */

const BOTON_PAGINA =
  "inline-grid h-9 md:h-8 min-w-8 place-items-center rounded-md border px-2 text-[13px] font-semibold tabular-nums " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:pointer-events-none disabled:opacity-40";

export type SustantivoPaginacion = { singular: string; plural: string };

export function PiePaginacion({
  total,
  pagina,
  paginas,
  cargando,
  error,
  onIr,
  onReintentar,
  sustantivo = { singular: "movimiento", plural: "movimientos" },
  etiquetaNav = "Paginación de movimientos",
  className,
}: {
  total: number;
  pagina: number;
  paginas: number;
  cargando: boolean;
  error: boolean;
  onIr: (pagina: number) => void;
  onReintentar: () => void;
  /** Cómo se llama lo que se cuenta: «pedido/pedidos», «artículo/artículos»… */
  sustantivo?: SustantivoPaginacion;
  /** Nombre accesible de la navegación de páginas. */
  etiquetaNav?: string;
  className?: string;
}) {
  const nombre = total === 1 ? sustantivo.singular : sustantivo.plural;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t bg-card px-3 py-2",
        className
      )}
    >
      <p role="status" aria-live="polite" className="min-w-0 text-xs tabular-nums text-text-2">
        {error
          ? "No se pudo cargar esta página."
          : `${total} ${nombre} · Página ${pagina} de ${paginas}`}
      </p>
      {error ? (
        <Button size="sm" variant="outline" onClick={onReintentar}>
          Reintentar
        </Button>
      ) : paginas > 1 && (
        <nav
          aria-label={etiquetaNav}
          aria-busy={cargando}
          className="flex flex-wrap items-center gap-1"
        >
          <button
            type="button"
            aria-label="Página anterior"
            disabled={pagina <= 1 || cargando}
            onClick={() => onIr(pagina - 1)}
            className={BOTON_PAGINA}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          {numerosDePagina(pagina, paginas).map((n, i) =>
            n === "…" ? (
              <span key={`e${i}`} aria-hidden className="px-1 text-text-3">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                aria-label={`Página ${n}`}
                aria-current={n === pagina ? "page" : undefined}
                disabled={cargando && n !== pagina}
                onClick={() => onIr(n)}
                className={cn(
                  BOTON_PAGINA,
                  n === pagina
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background text-foreground hover:bg-secondary"
                )}
              >
                {n}
              </button>
            )
          )}
          <button
            type="button"
            aria-label="Página siguiente"
            disabled={pagina >= paginas || cargando}
            onClick={() => onIr(pagina + 1)}
            className={BOTON_PAGINA}
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </nav>
      )}
    </div>
  );
}
