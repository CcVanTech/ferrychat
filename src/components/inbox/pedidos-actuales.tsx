"use client";

import { ChevronRight, Package } from "lucide-react";
import { formatMoneyCents } from "@/lib/money";
import { pedidosActuales, resumenPedidos } from "@/lib/pedidos-ui";
import { ordenarConFijados } from "@/lib/pedidos-fijados";
import { FilaPedidoCompacta } from "./fila-pedido-compacta";
import { usePedidosFijados } from "./use-pedidos-fijados";
import type { PedidoPanelDto } from "./panel-pedidos-partes";
import { AlertaSaldos } from "@/components/orders/alerta-saldos";
import type { SaldosVista } from "@/components/orders/use-saldos-contacto";

/**
 * Bloque «Pedidos actuales (N)» de la pestaña Detalles: una fila por pedido en
 * curso (folio, estado, total; 083: con fijado) y el resumen del contacto. Tocar una
 * fila abre ese pedido en la pestaña Pedidos; «Ver todos» abre la lista.
 */
export function PedidosActuales({
  pedidos, cargado, onAbrir, onVerTodos, saldos, onCobro,
}: {
  pedidos: PedidoPanelDto[];
  cargado: boolean;
  onAbrir: (id: string) => void;
  onVerTodos: () => void;
  saldos?: SaldosVista;
  onCobro?: (id: string) => void;
}) {
  const { fijados, alternar } = usePedidosFijados();
  const ahora = new Date();
  const actuales = pedidosActuales(pedidos);
  const resumen = resumenPedidos(pedidos, new Date(), (c, moneda) => formatMoneyCents(c, moneda) ?? "");
  return (
    <section aria-labelledby="pedidos-actuales-t" className="border-b p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 id="pedidos-actuales-t" className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
          <Package className="h-4 w-4 shrink-0 text-text-2" aria-hidden />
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
      {onCobro && saldos && <AlertaSaldos saldos={saldos} onCobro={onCobro} />}
      {!cargado ? (
        <p role="status" className="text-xs text-text-2">Cargando pedidos…</p>
      ) : actuales.length === 0 ? (
        <p className="text-xs text-text-2">Sin pedidos activos.</p>
      ) : (
        <ul className="-mx-1 space-y-2">
          {ordenarConFijados(actuales, fijados).map((p) => (
            <li key={p.id}>
              <FilaPedidoCompacta
                pedido={p} ahora={ahora} fijado={fijados.includes(p.id)}
                onAbrir={onAbrir} onAlternarFijado={alternar} variante="tarjeta"
              />
            </li>
          ))}
        </ul>
      )}
      {cargado && resumen && <p className="mt-2 text-xs text-text-2">{resumen}</p>}
    </section>
  );
}
