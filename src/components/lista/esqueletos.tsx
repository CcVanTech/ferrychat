"use client";

import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Esqueletos con la forma y el alto de las vistas de listado. Cada componente
 * lleva su propio `role="status"` con el texto que anuncia qué está cargando;
 * las barras son decorativas y usan tokens.
 */

function EsqueletoEtiquetaDia() {
  return (
    <div className="mx-0.5 mb-2 flex items-baseline justify-between gap-3">
      <Skeleton className="h-[11px] w-24" />
      <Skeleton className="h-[11px] w-6" />
    </div>
  );
}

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
      {conEtiqueta && <EsqueletoEtiquetaDia />}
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

/**
 * Fila de Pedidos de 72 px: hora, folio y cliente arriba; píldoras de entrega,
 * estado y cobro abajo; total y saldo a la derecha (el saldo reserva su hueco).
 */
function EsqueletoFilaPedido() {
  return (
    <div className="grid h-[72px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-xl border bg-card px-3.5">
      <div className="flex min-w-0 flex-col justify-center gap-[7px]">
        <div className="flex h-[18px] min-w-0 items-center gap-2.5">
          <Skeleton className="h-3 w-9 flex-none" />
          <Skeleton className="h-3 w-[72px] flex-none" />
          <Skeleton className="h-3.5 w-32 max-w-[45%]" />
        </div>
        <div className="flex h-5 min-w-0 items-center gap-1.5 overflow-hidden">
          <Skeleton className="h-5 w-[88px] shrink-0 rounded-full" />
          <Skeleton className="h-5 w-[78px] shrink-0 rounded-full" />
          <Skeleton className="hidden h-5 w-[70px] shrink-0 rounded-full sm:block" />
        </div>
      </div>
      <div className="flex w-24 max-[420px]:w-20 flex-col items-end justify-center gap-[7px]">
        <Skeleton className="h-[18px] w-16" />
        <Skeleton className="h-4 w-20 max-[420px]:w-16" />
      </div>
    </div>
  );
}

/** Lista de Pedidos: días + filas con la forma real de la fila R2-b. */
export function EsqueletoPedidosLista({
  texto,
  grupos = 2,
  filas = 4,
}: {
  texto: string;
  grupos?: number;
  filas?: number;
}) {
  return (
    <SkeletonRegion texto={texto} className="flex flex-col gap-2">
      {Array.from({ length: grupos }, (_, g) => (
        <div key={g} className={g > 0 ? "mt-[14px]" : undefined}>
          <EsqueletoEtiquetaDia />
          <div className="flex flex-col gap-2">
            {Array.from({ length: filas }, (_, i) => <EsqueletoFilaPedido key={i} />)}
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Tarjeta de Envío: nombre arriba, píldoras de estado, dirección abajo y saldo a la derecha. */
function EsqueletoFilaEnvio() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5 rounded-2xl border bg-card px-3 pb-2.5 pt-1">
      <div className="flex min-h-11 items-center pr-[calc(var(--area-seleccion)-8px)]">
        <Skeleton className="h-4 w-44 max-w-[60%]" />
      </div>
      <div className="flex h-5 min-w-0 items-center gap-1.5 overflow-hidden">
        <Skeleton className="h-5 w-[78px] shrink-0 rounded-full" />
        <Skeleton className="h-5 w-[92px] shrink-0 rounded-full" />
        <Skeleton className="hidden h-5 w-[84px] shrink-0 rounded-full sm:block" />
      </div>
      <div className="flex min-h-10 flex-1 items-end gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Skeleton className="h-3 w-full max-w-[320px]" />
          <Skeleton className="h-3 w-2/3 max-w-[220px]" />
        </div>
        <div className="ml-auto flex shrink-0 flex-col items-end gap-1">
          <Skeleton className="h-2.5 w-10" />
          <Skeleton className="h-3.5 w-16" />
        </div>
      </div>
    </div>
  );
}

/** Envíos: grupos por día con las tarjetas de envío con su forma real. */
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
            {Array.from({ length: filas }, (_, i) => <EsqueletoFilaEnvio key={i} />)}
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

/**
 * Fila de Inventario: miniatura, nombre/SKU/categoría, existencia y estado, y
 * precio a la derecha; con el separador y el bloque de abajo como la real.
 */
function EsqueletoFilaInventario() {
  return (
    <div className="flex w-full flex-wrap items-center gap-x-3.5 gap-y-1 rounded-xl border bg-card px-3.5 py-3">
      <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
      <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-1.5">
        <Skeleton className="h-3.5 w-44 max-w-[70%]" />
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="h-3.5 w-20 shrink-0" />
      <Skeleton className="h-5 w-[72px] shrink-0 rounded-full" />
      <div className="ml-auto flex min-w-[72px] shrink-0 flex-col items-end gap-1.5">
        <Skeleton className="h-2.5 w-12" />
        <Skeleton className="h-3.5 w-16" />
      </div>
    </div>
  );
}

/** Lista de Inventario: días con filas (Cargando inventario…). */
export function EsqueletoInventarioLista({
  texto,
  filas = 5,
}: {
  texto: string;
  filas?: number;
}) {
  return (
    <SkeletonRegion texto={texto} className="flex flex-col gap-2">
      <EsqueletoEtiquetaDia />
      {Array.from({ length: filas }, (_, i) => <EsqueletoFilaInventario key={i} />)}
    </SkeletonRegion>
  );
}

/** Tarjeta de Inventario: vista previa, nombre a dos líneas, SKU y precio/existencia abajo. */
function EsqueletoTarjetaInventario() {
  return (
    <div className="flex h-[190px] w-full flex-col overflow-hidden rounded-xl border bg-card">
      <div className="flex h-[96px] shrink-0 items-center justify-center bg-subtle">
        <Skeleton className="h-10 w-10 rounded-lg" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 p-3">
        <Skeleton className="h-3.5 w-[82%]" />
        <Skeleton className="h-3 w-24" />
        <div className="mt-auto flex items-end justify-between gap-2 border-t pt-2">
          <div className="flex flex-col gap-1">
            <Skeleton className="h-2.5 w-10" />
            <Skeleton className="h-4 w-16" />
          </div>
          <div className="flex flex-col items-end gap-1">
            <Skeleton className="h-2.5 w-12" />
            <Skeleton className="h-4 w-8" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Tarjetas de Inventario: cuadrícula responsive con la forma real de cada tarjeta. */
export function EsqueletoTarjetas({
  texto,
  tarjetas = 6,
}: {
  texto: string;
  tarjetas?: number;
}) {
  return (
    <SkeletonRegion
      texto={texto}
      className="grid grid-cols-2 gap-3 min-[480px]:[grid-template-columns:repeat(auto-fill,minmax(208px,1fr))]"
    >
      {Array.from({ length: tarjetas }, (_, i) => <EsqueletoTarjetaInventario key={i} />)}
    </SkeletonRegion>
  );
}

/** Fila de Movimiento: hora a la izquierda, tipo · delta · saldo y artículo abajo. */
function EsqueletoFilaMovimiento() {
  return (
    <div className="flex w-full min-w-0 items-start gap-3 rounded-xl border bg-card px-3.5 py-3">
      <Skeleton className="h-3 w-10 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-10" />
          <Skeleton className="h-3 w-16" />
        </div>
        <Skeleton className="h-3 w-2/3 max-w-[300px]" />
      </div>
    </div>
  );
}

/** Lista de Movimientos: días con filas de hora, tipo y artículo. */
export function EsqueletoMovimientosLista({
  texto,
  filas = 6,
}: {
  texto: string;
  filas?: number;
}) {
  return (
    <SkeletonRegion texto={texto} className="flex flex-col gap-2">
      <EsqueletoEtiquetaDia />
      {Array.from({ length: filas }, (_, i) => <EsqueletoFilaMovimiento key={i} />)}
    </SkeletonRegion>
  );
}

/** Fila de Contacto: avatar, nombre y píldoras, y las acciones a la derecha. */
function EsqueletoFilaContacto() {
  return (
    <div className="flex items-center gap-x-3 rounded-lg border bg-card px-3 py-3 sm:gap-x-4 sm:px-4">
      <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Skeleton className="h-3.5 w-36 max-w-[55%]" />
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="hidden h-5 w-20 rounded-full sm:block" />
        </div>
        <Skeleton className="h-3 w-28" />
      </div>
      <div className="hidden shrink-0 items-center gap-2 sm:flex">
        <Skeleton className="h-8 w-20 rounded-full" />
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>
    </div>
  );
}

/** Lista de Contactos con filas de avatar y acciones. */
export function EsqueletoContactosLista({
  texto,
  filas = 6,
}: {
  texto: string;
  filas?: number;
}) {
  return (
    <SkeletonRegion texto={texto} className="flex flex-col gap-2">
      {Array.from({ length: filas }, (_, i) => <EsqueletoFilaContacto key={i} />)}
    </SkeletonRegion>
  );
}

/** Columnas de Pipeline: franja, cabecera, tarjetas y pie con el total. */
export function EsqueletoPipeline({ texto, columnas = 4, tarjetas = 3 }: { texto: string; columnas?: number; tarjetas?: number }) {
  return (
    <SkeletonRegion texto={texto} className="flex h-full min-h-0 flex-col gap-3 p-3 sm:p-4">
      <Skeleton className="h-[38px] w-full rounded-md" />
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-9 w-44 rounded-full" />
        <Skeleton className="ml-auto h-4 w-20" />
      </div>
      {/* El tablero de verdad se desliza en su propio contenedor; el esqueleto
          hace lo mismo: si no, en el teléfono desborda `main` (que recorta) y
          las columnas quedan cortadas sin poder alcanzarlas. */}
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto">
        {Array.from({ length: columnas }, (_, c) => (
          <div key={c} className="flex min-h-0 min-w-[280px] max-w-[360px] flex-1 basis-0 flex-col overflow-hidden rounded-lg border border-border-strong bg-subtle">
            <Skeleton className="h-1 w-full rounded-none" />
            <div className="flex items-center justify-between px-3 py-2.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-[22px] w-7 rounded-full" />
            </div>
            <div className="flex flex-1 flex-col gap-2 overflow-hidden p-2">
              {Array.from({ length: tarjetas }, (_, i) => (
                <div key={i} className="flex h-[84px] flex-col justify-between rounded-md border border-border-strong bg-card p-2.5 shadow-sm">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <Skeleton className="h-3.5 w-28 max-w-[80%]" />
                      <Skeleton className="h-2.5 w-24" />
                    </div>
                    <Skeleton className="h-6 w-6 shrink-0 rounded" />
                  </div>
                  <Skeleton className="ml-auto h-3.5 w-16" />
                </div>
              ))}
            </div>
            <div className="border-t px-3 py-2">
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Tabla de Envíos con su cabecera de 7 columnas. */
export function EsqueletoTablaEnvios({ texto, filas = 8 }: { texto: string; filas?: number }) {
  return <EsqueletoTabla texto={texto} filas={filas} columnas={7} />;
}
