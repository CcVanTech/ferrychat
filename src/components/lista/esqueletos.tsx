"use client";

import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Esqueletos con la forma y el alto de las vistas de listado. Cada componente
 * lleva su propio `role="status"` con el texto que anuncia qué está cargando;
 * las barras son decorativas y usan tokens.
 */

/** Lista: etiqueta de día (fuera de las tarjetas) + filas en tarjeta. */
export function EsqueletoLista({
  texto,
  filas = 6,
  alto = "h-[72px]",
  conEtiqueta = true,
}: {
  texto: string;
  filas?: number;
  /** Alto visible de cada fila, el mismo de la tarjeta real. */
  alto?: string;
  conEtiqueta?: boolean;
}) {
  return (
    <SkeletonRegion texto={texto} className="flex flex-col gap-2">
      {conEtiqueta && (
        <div className="mx-0.5 mb-2 flex items-baseline justify-between gap-3">
          <Skeleton className="h-[11px] w-24" />
          <Skeleton className="h-[11px] w-6" />
        </div>
      )}
      {Array.from({ length: filas }, (_, i) => (
        <Skeleton key={i} className={cn("w-full rounded-xl", alto)} />
      ))}
    </SkeletonRegion>
  );
}

/** Tabla: contenedor con borde, cabecera y filas de columnas. */
export function EsqueletoTabla({
  texto,
  filas = 8,
  columnas = 5,
}: {
  texto: string;
  filas?: number;
  columnas?: number;
}) {
  return (
    <SkeletonRegion texto={texto} className="w-full overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-4 border-b bg-subtle px-3.5 py-3">
        {Array.from({ length: columnas }, (_, i) => (
          <Skeleton key={i} className={cn("h-2.5", i === 0 ? "w-16" : "w-full max-w-[110px]")} />
        ))}
      </div>
      {Array.from({ length: filas }, (_, f) => (
        <div key={f} className="flex items-center gap-4 border-b px-3.5 py-3.5 last:border-0">
          {Array.from({ length: columnas }, (_, c) => (
            <Skeleton key={c} className={cn("h-3", c === 0 ? "w-16" : "w-full max-w-[110px]")} />
          ))}
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Cuadrícula de tarjetas (Inventario): mismas columnas y alto mínimo que la vista real. */
export function EsqueletoTarjetas({
  texto,
  tarjetas = 6,
  alto = "h-[150px]",
  columnas = true,
}: {
  texto: string;
  tarjetas?: number;
  alto?: string;
  /** Rejilla responsive 1/2/3/4 como la de Tarjetas; con `false`, una sola columna. */
  columnas?: boolean;
}) {
  return (
    <SkeletonRegion
      texto={texto}
      className={cn(
        columnas
          ? "grid grid-cols-2 gap-3 min-[480px]:[grid-template-columns:repeat(auto-fill,minmax(208px,1fr))]"
          : "flex flex-col gap-2"
      )}
    >
      {Array.from({ length: tarjetas }, (_, i) => (
        <Skeleton key={i} className={cn("w-full rounded-xl", alto)} />
      ))}
    </SkeletonRegion>
  );
}

/** Cabecera de día de Envíos (Hoy · 3 pedidos) + tarjetas de envío. */
export function EsqueletoEnvios({
  texto,
  grupos = 2,
  filas = 3,
}: {
  texto: string;
  grupos?: number;
  filas?: number;
}) {
  return (
    <SkeletonRegion texto={texto} className="flex flex-col gap-4">
      {Array.from({ length: grupos }, (_, g) => (
        <div key={g} className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-28" />
          <div className="flex flex-col gap-1.5">
            {Array.from({ length: filas }, (_, i) => (
              <Skeleton key={i} className="h-[76px] w-full rounded-xl" />
            ))}
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function EsqueletoPipeline({ texto, columnas = 4, tarjetas = 3 }: { texto: string; columnas?: number; tarjetas?: number }) {
  return (
    <SkeletonRegion texto={texto} className="flex h-full gap-3">
      {Array.from({ length: columnas }, (_, c) => (
        <div key={c} className="flex h-full w-64 shrink-0 flex-col overflow-hidden rounded-lg border border-border-strong bg-subtle">
          <Skeleton className="h-1 w-full rounded-none" />
          <div className="flex items-center justify-between px-3 py-2.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-[22px] w-7 rounded-full" />
          </div>
          <div className="flex flex-1 flex-col gap-2 overflow-hidden p-2">
            {Array.from({ length: tarjetas }, (_, i) => (
              <Skeleton key={i} className="h-[86px] w-full rounded-md" />
            ))}
          </div>
          <div className="border-t px-3 py-2">
            <Skeleton className="h-3 w-28" />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Tabla de Envíos con su cabecera de 7 columnas. */
export function EsqueletoTablaEnvios({ texto, filas = 8 }: { texto: string; filas?: number }) {
  return <EsqueletoTabla texto={texto} filas={filas} columnas={7} />;
}
