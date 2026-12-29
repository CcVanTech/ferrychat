/**
 * 134 — Saldo pendiente a la vista (lista de chats, conversación y Pipeline).
 * Puro y sin servidor: la forma de la respuesta por lote y cómo se escribe.
 */
import { formatMoneyCents } from "@/lib/money";

export type PedidoConSaldo = { id: string; currency: string; saldoMinor: number };
export type SaldosPorContacto = Record<string, PedidoConSaldo[]>;

const esPedido = (x: unknown): x is PedidoConSaldo => {
  const p = x as Partial<PedidoConSaldo> | null;
  return !!p && typeof p.id === "string" && typeof p.currency === "string"
    && typeof p.saldoMinor === "number" && Number.isFinite(p.saldoMinor);
};

/** Una forma inesperada es `null` (no se pudo leer), nunca «nadie debe». */
export function interpretarSaldosPorContacto(cuerpo: unknown): SaldosPorContacto | null {
  const c = (cuerpo as { contactos?: unknown } | null)?.contactos;
  if (!c || typeof c !== "object" || Array.isArray(c)) return null;
  return Object.values(c).every((l) => Array.isArray(l) && l.every(esPedido)) ? (c as SaldosPorContacto) : null;
}

/** «$75.00», o «$75.00 + PEN 20.00»: monedas distintas no se suman. */
export function textoDeSaldo(pedidos: readonly PedidoConSaldo[]): string {
  const porMoneda = new Map<string, number>();
  for (const p of pedidos) porMoneda.set(p.currency, (porMoneda.get(p.currency) ?? 0) + p.saldoMinor);
  return [...porMoneda].map(([moneda, minor]) => formatMoneyCents(minor, moneda)).join(" + ");
}
