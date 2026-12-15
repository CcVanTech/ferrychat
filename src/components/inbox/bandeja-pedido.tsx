"use client";

import { useId, useState } from "react";
import { ChevronUp, Minus, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  textoResumen, topeDeStock, totalesDeBandeja, type ArticuloCatalogo, type Renglon,
} from "@/lib/pedidos-catalogo";

/** Área táctil de 44 px alrededor de un control visible de 36. */
const AREA = "relative before:absolute before:-inset-1 before:content-['']";
const BOTON_RED =
  "grid h-9 w-9 shrink-0 place-items-center rounded-full border border-input bg-background text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

/** «− N +» compacto de la bandeja: 36 px visibles, área táctil de 44, tope de stock. */
export function CantidadCompacta({
  valor, max, nombre, onCambio, deshabilitado,
}: { valor: number; max?: number; nombre: string; onCambio: (n: number) => void; deshabilitado?: boolean }) {
  const enTope = max !== undefined && valor >= max;
  return (
    <div className="inline-flex items-center gap-2">
      <Tooltip texto={`Quitar uno: ${nombre}`} alinear="inicio">
        {(d) => (
          <button type="button" className={cn(BOTON_RED, AREA)} aria-label={`Quitar uno: ${nombre}`} aria-describedby={d}
            disabled={deshabilitado || valor <= 1} onClick={() => onCambio(valor - 1)}>
            <Minus className="h-4 w-4" aria-hidden />
          </button>
        )}
      </Tooltip>
      <span aria-live="polite" className="min-w-6 text-center text-sm font-semibold tabular-nums"><span className="sr-only">Cantidad de {nombre}: </span>{valor}</span>
      <Tooltip texto={`Agregar uno: ${nombre}`} alinear="inicio">
        {(d) => (
          <button type="button" className={cn(BOTON_RED, AREA)} aria-label={`Agregar uno: ${nombre}`} aria-describedby={d}
            disabled={deshabilitado || enTope} onClick={() => onCambio(valor + 1)}>
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        )}
      </Tooltip>
    </div>
  );
}

/** Un renglón de «En el pedido»: nombre, cantidad, precio, subtotal y «×» quitar. */
export function RenglonBandeja({
  renglon, articulo, dinero, onCantidad, onQuitar, deshabilitado,
}: {
  renglon: Renglon;
  articulo: ArticuloCatalogo | undefined;
  dinero: (centavos: number) => string;
  onCantidad: (n: number) => void;
  onQuitar: () => void;
  deshabilitado?: boolean;
}) {
  const nombre = articulo?.name ?? "Artículo";
  const tope = articulo ? Math.max(topeDeStock(articulo.stock), 1) : undefined;
  const precio = articulo?.priceMinor;
  const enTope = tope !== undefined && renglon.quantity >= tope;
  return (
    <li className="space-y-1 border-t py-2 first:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 min-w-0 break-words text-sm font-medium">{nombre}</p>
        <Tooltip texto={`Quitar ${nombre} del pedido`}>
          {(d) => (
            <button type="button" aria-label={`Quitar ${nombre} del pedido`} aria-describedby={d} disabled={deshabilitado} onClick={onQuitar}
              className={cn(BOTON_RED, AREA, "text-text-2")}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </Tooltip>
      </div>
      <div className="flex items-center justify-between gap-2">
        <CantidadCompacta valor={renglon.quantity} max={tope} nombre={nombre} onCambio={onCantidad} deshabilitado={deshabilitado} />
        <div className="min-w-0 text-right text-xs text-text-2">
          {precio !== null && precio !== undefined ? (
            <>
              <span className="block tabular-nums">{dinero(precio)} c/u</span>
              <span className="block text-sm font-semibold tabular-nums text-foreground">{dinero(precio * renglon.quantity)}</span>
            </>
          ) : <span>Sin precio</span>}
        </div>
      </div>
      {enTope && tope !== undefined && <p className="text-xs text-text-2">Máx. {tope}</p>}
    </li>
  );
}

/** Lista de renglones sin marco; la usan la bandeja y el formulario de «Nuevo pedido». */
export function ListaRenglones({
  renglones, catalogo, dinero, onCantidad, onQuitar, deshabilitado, className,
}: {
  renglones: ReadonlyArray<Renglon>;
  catalogo: ReadonlyArray<ArticuloCatalogo>;
  dinero: (centavos: number) => string;
  onCantidad: (itemId: string, n: number) => void;
  onQuitar: (itemId: string) => void;
  deshabilitado?: boolean;
  className?: string;
}) {
  return (
    <ul aria-label="Artículos en el pedido" className={className}>
      {renglones.map((r) => (
        <RenglonBandeja key={r.inventoryItemId} renglon={r} articulo={catalogo.find((a) => a.id === r.inventoryItemId)}
          dinero={dinero} deshabilitado={deshabilitado}
          onCantidad={(n) => onCantidad(r.inventoryItemId, n)} onQuitar={() => onQuitar(r.inventoryItemId)} />
      ))}
    </ul>
  );
}

/**
 * «En el pedido». Móvil: pie fijo plegable con «N artículos · $total» (no se
 * arrastra). ≥ 700 px: columna lateral siempre abierta. Un solo árbol DOM:
 * la clase responsive decide si el cuerpo está plegado.
 */
export function BandejaPedido({
  renglones, catalogo, dinero, onCantidad, onQuitar, onListo, etiquetaListo, listoDeshabilitado,
}: {
  renglones: ReadonlyArray<Renglon>;
  catalogo: ReadonlyArray<ArticuloCatalogo>;
  dinero: (centavos: number) => string;
  onCantidad: (itemId: string, n: number) => void;
  onQuitar: (itemId: string) => void;
  onListo: () => void;
  etiquetaListo: string;
  listoDeshabilitado?: boolean;
}) {
  const [abierta, setAbierta] = useState(false);
  const cuerpoId = useId();
  const t = totalesDeBandeja(renglones, catalogo);
  const total = t.sinPrecio && t.totalMinor === 0 ? null : dinero(t.totalMinor);
  const resumen = textoResumen(t, total);

  return (
    <section aria-label="En el pedido"
      className="flex min-h-0 shrink-0 flex-col border-t bg-card min-[700px]:w-[272px] min-[700px]:border-l min-[700px]:border-t-0">
      <button type="button" aria-expanded={abierta} aria-controls={cuerpoId} onClick={() => setAbierta((v) => !v)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring min-[700px]:hidden">
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-text-2">En el pedido</span>
          <span className="block truncate text-sm font-bold tabular-nums">{resumen}</span>
        </span>
        <ChevronUp aria-hidden className={cn("h-4 w-4 shrink-0 transition-transform", abierta && "rotate-180")} />
      </button>
      <h3 className="hidden px-4 pt-4 text-sm font-bold min-[700px]:block">En el pedido</h3>
      <div id={cuerpoId}
        className={cn("min-h-0 flex-1 overflow-y-auto px-4 max-h-[40dvh] min-[700px]:max-h-none", abierta ? "block" : "hidden min-[700px]:block")}>
        {renglones.length === 0 ? (
          <p className="py-3 text-sm text-text-2">Todavía no hay artículos. Agrega desde el catálogo.</p>
        ) : (
          <ListaRenglones renglones={renglones} catalogo={catalogo} dinero={dinero} onCantidad={onCantidad} onQuitar={onQuitar} />
        )}
      </div>
      <div className="space-y-2 border-t px-4 py-3">
        <p className="hidden text-sm font-bold tabular-nums min-[700px]:block">{resumen}</p>
        <Button className="h-11 w-full" disabled={listoDeshabilitado} onClick={onListo}>{etiquetaListo}</Button>
      </div>
    </section>
  );
}
