"use client";

import { ChevronRight, ClipboardList } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import {
  ETIQUETA_ESTADO, folioPedido, minipista, pedidosActuales, resumenPedidos, textoTotal, tipoDe,
  type EstadoPedido,
} from "@/lib/pedidos-ui";
import { ChipEstadoPedido, EtiquetaTipo, MiniPistaPedido, type PedidoPanelDto } from "./panel-pedidos-partes";

/**
 * Bloque «Pedidos actuales (N)» de la pestaña Detalles: una fila por pedido en
 * curso (folio, estado, total, minipista) y el resumen del contacto. Tocar una
 * fila abre ese pedido en la pestaña Pedidos; «Ver todos» abre la lista.
 */
export function PedidosActuales({
  pedidos, cargado, onAbrir, onVerTodos,
}: {
  pedidos: PedidoPanelDto[];
  cargado: boolean;
  onAbrir: (id: string) => void;
  onVerTodos: () => void;
}) {
  const actuales = pedidosActuales(pedidos);
  const resumen = resumenPedidos(pedidos, new Date(), (c, moneda) => formatMoneyCents(c, moneda) ?? "");
  return (
    <section aria-labelledby="pedidos-actuales-t" className="border-b p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 id="pedidos-actuales-t" className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
          <ClipboardList className="h-4 w-4 shrink-0 text-text-2" aria-hidden />
          <span className="truncate">Pedidos actuales ({actuales.length})</span>
        </h4>
        <button
          type="button"
          onClick={onVerTodos}
          aria-label="Ver todos los pedidos, abre la pestaña Pedidos"
          className="relative inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full px-2.5 text-xs font-semibold text-brand-text before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Ver todos <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
      {!cargado ? (
        <p role="status" className="text-xs text-text-2">Cargando pedidos…</p>
      ) : actuales.length === 0 ? (
        <p className="text-xs text-text-2">Sin pedidos activos.</p>
      ) : (
        <ul className="space-y-2">
          {actuales.map((p) => {
            const folio = folioPedido(p.id);
            const total = textoTotal(p, (c) => formatMoneyCents(c, p.currency) ?? "");
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onAbrir(p.id)}
                  aria-label={`${folio}, ${ETIQUETA_ESTADO[p.status as EstadoPedido] ?? p.status}, ${total}, ${minipista(p.status).texto}. Abrir el pedido`}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-2 rounded-2xl border bg-card px-3 py-2 text-left hover:bg-accent",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  )}
                >
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="min-w-[9ch] truncate font-mono text-sm font-semibold text-foreground">{folio}</span>
                      <ChipEstadoPedido status={p.status} />
                      <span className="ml-auto shrink-0 whitespace-nowrap text-sm font-bold tabular-nums text-foreground">{total}</span>
                    </span>
                    <span className="flex min-w-0 items-center gap-2">
                      <EtiquetaTipo tipo={tipoDe(p)} />
                      <MiniPistaPedido status={p.status} className="flex-1" />
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-2" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {cargado && resumen && <p className="mt-2 text-xs text-text-2">{resumen}</p>}
    </section>
  );
}
