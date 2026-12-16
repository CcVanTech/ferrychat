"use client";

import { TriangleAlert } from "lucide-react";
import { formatMoneyCents } from "@/lib/money";
import { folioPedido } from "@/lib/pedidos-ui";
import { saldoDeContacto } from "@/lib/saldos";
import { useSaldos } from "@/components/use-saldos";

/** Franja roja de la conversación cuando el cliente debe un pedido. */
export function FranjaSaldo({ contactId, onAbonar }: { contactId: string; onAbonar: (orderId: string) => void }) {
  const suyo = saldoDeContacto(useSaldos(), contactId);
  const pedido = suyo?.pedidos[0];
  if (!suyo || !pedido) return null;
  const que = suyo.pedidos.length === 1 ? `Pedido ${folioPedido(pedido.orderId)}` : `${suyo.pedidos.length} pedidos`;
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-danger-soft bg-danger-tint px-4 py-2">
      <p className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-danger-text">
        <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
        <span className="truncate">{que} con saldo pendiente: {formatMoneyCents(suyo.saldoMinor, suyo.currency)}</span>
      </p>
      <button
        type="button"
        onClick={() => onAbonar(pedido.orderId)}
        className="h-9 shrink-0 rounded-md border border-danger-soft bg-background px-3 text-[13px] font-semibold text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Registrar abono
      </button>
    </div>
  );
}
