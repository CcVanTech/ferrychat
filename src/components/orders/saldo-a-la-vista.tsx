"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { folioPedido } from "@/lib/eventos-hilo";
import { textoDeSaldo, type PedidoConSaldo } from "@/lib/saldos-directorio";

/** 134 — «Debe $75.00» en la fila del chat y en la tarjeta del Pipeline. */
export function ChipDeuda({ pedidos }: { pedidos?: PedidoConSaldo[] }) {
  if (!pedidos?.length) return null;
  return (
    <Chip tono="warning" marca="ninguna" className="min-w-0 font-semibold">
      <span data-deuda className="truncate">Debe {textoDeSaldo(pedidos)}</span>
    </Chip>
  );
}

/** Sin lectura no se puede decir quién debe: se avisa en vez de callar. */
export function AvisoSaldosSinLeer({ onReintentar }: { onReintentar: () => void }) {
  return (
    <div role="alert" className="flex shrink-0 items-center justify-between gap-2 border-b bg-warning-tint px-4 py-1 text-xs text-warning-text">
      <span>No se pudieron consultar los saldos.</span>
      <Button size="sm" variant="ghost" onClick={onReintentar}>Reintentar</Button>
    </div>
  );
}

/** Franja de la conversación. Sin `onAbonar` (sin permiso) solo informa. */
export function FranjaSaldo({ pedidos, onAbonar }: { pedidos?: PedidoConSaldo[]; onAbonar?: (orderId: string) => void }) {
  const [abierta, setAbierta] = useState(false);
  if (!pedidos?.length) return null;
  const varios = pedidos.length > 1;
  const que = varios ? `${pedidos.length} pedidos` : `Pedido ${folioPedido(pedidos[0]!.id)}`;
  return (
    <section
      aria-label="Saldo pendiente"
      className="shrink-0 border-b border-warning-soft bg-warning-tint px-3 py-1 text-warning-text md:px-4 lg:rounded-xl lg:border"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-xs font-semibold [overflow-wrap:anywhere] sm:text-[13px]">
          {que} con saldo pendiente: <span className="whitespace-nowrap">{textoDeSaldo(pedidos)}</span>
        </p>
        {onAbonar && (
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            aria-expanded={varios ? abierta : undefined}
            onClick={() => (varios ? setAbierta((v) => !v) : onAbonar(pedidos[0]!.id))}
          >
            Registrar abono
          </Button>
        )}
      </div>
      {onAbonar && varios && abierta && (
        <ul aria-label="Elegir pedido para abonar" className="max-h-40 divide-y divide-warning-soft overflow-y-auto">
          {pedidos.map((p) => (
            <li key={p.id}>
              <Button
                size="sm"
                variant="ghost"
                className="w-full justify-between"
                onClick={() => {
                  setAbierta(false);
                  onAbonar(p.id);
                }}
              >
                <span className="font-mono">{folioPedido(p.id)}</span>
                <span>{textoDeSaldo([p])}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
