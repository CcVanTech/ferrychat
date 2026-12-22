"use client";

import { useLayoutEffect, useRef } from "react";
import { Pin } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import {
  ETIQUETA_ESTADO, ETIQUETA_TIPO, folioPedido, minipista, textoLinea2, textoTotal, tipoDe, type EstadoPedido,
} from "@/lib/pedidos-ui";
import { AREA_44_CUADRADO, ChipEstadoPedido, type PedidoPanelDto } from "./panel-pedidos-partes";
import { useZonaNegocio } from "@/components/zona-negocio";

/**
 * 083 — Botón de fijar un pedido (chincheta). Hermano del botón de abrir, nunca
 * anidado. Tras fijar o quitar, el foco se queda en este mismo botón aunque la
 * fila cambie de lugar y el navegador la haya movido de nodo.
 */
export function BotonFijarPedido({
  fijado, onAlternar, className,
}: { fijado: boolean; onAlternar: () => void; className?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const recuperarFoco = useRef(false);
  useLayoutEffect(() => {
    if (recuperarFoco.current) {
      recuperarFoco.current = false;
      ref.current?.focus();
    }
  }, [fijado]);
  const nombre = fijado ? "Quitar fijado" : "Fijar pedido";
  return (
    <button
      ref={ref}
      type="button"
      aria-label={nombre}
      title={nombre}
      aria-pressed={fijado}
      onClick={(e) => {
        e.stopPropagation();
        recuperarFoco.current = true;
        onAlternar();
      }}
      className={cn(
        AREA_44_CUADRADO,
        "grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        fijado ? "text-brand-text" : "text-text-2",
        className
      )}
    >
      <Pin aria-hidden className={cn("h-4 w-4", fijado && "-rotate-45 fill-current")} />
    </button>
  );
}

/** Nombre accesible de la fila: conserva folio, tipo, estado, pista, total y la acción. */
export function etiquetaFilaPedido(p: PedidoPanelDto, total: string): string {
  return `${folioPedido(p.id)}, ${ETIQUETA_TIPO[tipoDe(p)]}, ${ETIQUETA_ESTADO[p.status as EstadoPedido] ?? p.status}, ${minipista(p.status).texto}, ${total}. Abrir el pedido`;
}

/**
 * Fila compacta: una línea principal (folio · estado · total) y una secundaria
 * pequeña (tipo · fecha · artículos). La fila es un contenedor con dos botones
 * hermanos: abrir el pedido (ocupa el ancho) y fijar. La minipista queda en el
 * `title` y en el nombre accesible: el chip de estado ya dice lo mismo.
 */
export function FilaPedidoCompacta({
  pedido, ahora, fijado, onAbrir, onAlternarFijado, variante,
}: {
  pedido: PedidoPanelDto;
  ahora: Date;
  fijado: boolean;
  onAbrir: (id: string) => void;
  onAlternarFijado: (id: string) => void;
  /** `tarjeta`: borde redondeado (Detalles); `lista`: filas a ancho completo con divisor. */
  variante: "tarjeta" | "lista";
}) {
  const zona = useZonaNegocio();
  const total = textoTotal(pedido, (c) => formatMoneyCents(c, pedido.currency) ?? "");
  const folio = folioPedido(pedido.id);
  const estado = ETIQUETA_ESTADO[pedido.status as EstadoPedido] ?? pedido.status;
  return (
    <div
      className={cn(
        "flex min-h-11 items-center",
        variante === "tarjeta"
          ? "rounded-2xl border bg-card pr-1.5 hover:bg-accent"
          : "border-b border-border pr-1.5 hover:bg-accent"
      )}
    >
      <button
        type="button"
        onClick={() => onAbrir(pedido.id)}
        aria-label={etiquetaFilaPedido(pedido, total)}
        title={`${estado} · ${minipista(pedido.status).texto}`}
        className={cn(
          "flex min-h-11 min-w-0 flex-1 flex-col justify-center py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          variante === "tarjeta" ? "rounded-2xl pl-2" : "pl-3 focus-visible:ring-inset"
        )}
      >
        <span className="flex w-full items-center gap-1 whitespace-nowrap">
          <span className="shrink-0 font-mono text-[13px] font-semibold text-foreground">{folio}</span>
          <ChipEstadoPedido status={pedido.status} className="px-1.5 text-xs" />
          <span className="ml-auto shrink-0 text-sm font-bold tabular-nums text-foreground">{total}</span>
        </span>
        <span className="block w-full truncate text-xs text-text-2">{textoLinea2(pedido, ahora, true, zona)}</span>
      </button>
      <BotonFijarPedido fijado={fijado} onAlternar={() => onAlternarFijado(pedido.id)} />
    </div>
  );
}
