"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMoneyCents } from "@/lib/money";
import { folioPedido } from "@/lib/pedidos-ui";
import { useSaldos } from "./use-saldos";

/** «N saldos pendientes» de la barra superior: al pulsar, la lista de pedidos. */
export function MenuSaldos() {
  const saldos = useSaldos();
  const [abierto, setAbierto] = useState(false);
  if (saldos.length === 0) return null;
  const texto = saldos.length === 1 ? "1 saldo pendiente" : `${saldos.length} saldos pendientes`;
  return (
    <div
      className="relative shrink-0"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false); }}
      onKeyDown={(e) => { if (e.key === "Escape") setAbierto(false); }}
    >
      <button
        type="button"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className="h-8 rounded-full border border-danger-soft bg-danger-tint px-3 text-xs font-semibold text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        $ {texto}
      </button>
      {abierto && (
        <ul className="absolute right-0 top-10 z-50 max-h-80 w-72 overflow-y-auto rounded-lg border bg-popover p-1 shadow-pop">
          {saldos.map((s) => (
            <li key={s.orderId}>
              <Link
                href={s.conversationId ? `/inbox?conversation=${s.conversationId}` : `/inbox?contact=${s.contactId}`}
                onClick={() => setAbierto(false)}
                className="flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{s.contactName}</span>
                  <span className="block truncate text-xs text-text-2">{folioPedido(s.orderId)}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-danger-text">{formatMoneyCents(s.saldoMinor, s.currency)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
