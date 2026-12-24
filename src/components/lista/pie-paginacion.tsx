"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkeletonDato } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { numerosDePagina } from "@/lib/movimientos-pagina";

/**
 * 080 — Pie de paginación compartido por los listados (Pedidos, Inventario,
 * Movimientos y Envíos). 102 — Con `mostrando`/`totalGeneral` añade el rango
 * visible y el total general sin filtros («Mostrando 1–25 de 37 · 142 en
 * total · Página 1 de 6»); sin ellos conserva el texto histórico.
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
export type MostrandoDePagina = { desde: number; hasta: number };

/** Texto visible del pie, puro para probarlo sin DOM. */
export function textoPiePaginacion({
  total,
  pagina,
  paginas,
  sustantivo = { singular: "movimiento", plural: "movimientos" },
  mostrando,
  totalGeneral,
}: {
  total: number;
  pagina: number;
  paginas: number;
  sustantivo?: SustantivoPaginacion;
  mostrando?: MostrandoDePagina;
  totalGeneral?: number;
}): string {
  const nombre = total === 1 ? sustantivo.singular : sustantivo.plural;
  if (mostrando === undefined && totalGeneral === undefined) {
    return `${total} ${nombre} · Página ${pagina} de ${paginas}`;
  }
  const rango = !mostrando || total === 0 || mostrando.hasta < mostrando.desde
    ? "Mostrando 0 de 0"
    : `Mostrando ${mostrando.desde}–${mostrando.hasta} de ${total}`;
  const general = typeof totalGeneral === "number" ? ` · ${totalGeneral} en total` : "";
  return `${rango}${general} · Página ${pagina} de ${paginas}`;
}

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
  mostrando,
  totalGeneral,
  className,
  sinDatos = false,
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
  /** Rango visible de la página (1-based) para el texto «Mostrando 1–25 de 37». */
  mostrando?: MostrandoDePagina;
  /** Total antes de filtros de la persona para «· 142 en total». */
  totalGeneral?: number;
  className?: string;
  /** Primera carga sin datos: el texto se sustituye por un esqueleto (ni ceros falsos ni ceros al lector). */
  sinDatos?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t bg-card px-3 py-2",
        className
      )}
    >
      <p role="status" aria-live="polite" className="inline-flex min-h-4 min-w-0 items-center text-xs tabular-nums text-text-2">
        {error
          ? "No se pudo cargar esta página."
          : sinDatos
            ? <SkeletonDato ancho="w-64" />
            : textoPiePaginacion({ total, pagina, paginas, sustantivo, mostrando, totalGeneral })}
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
