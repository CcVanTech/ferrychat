/**
 * Alerta de saldo pendiente. Avisa de pedidos confirmados, en preparación o
 * entregados que aún deben dinero; borradores y cancelados no alertan.
 */
export const ESTADOS_CON_ALERTA = ["confirmado", "preparando", "entregado"] as const;

export function alertaDeSaldo(estado: string, saldoMinor: number): boolean {
  return (ESTADOS_CON_ALERTA as readonly string[]).includes(estado) && saldoMinor > 0;
}

export type SaldoPendiente = {
  orderId: string;
  contactId: string;
  contactName: string;
  conversationId: string | null;
  saldoMinor: number;
  totalMinor: number;
  currency: string;
};

/** Lo que debe un contacto: un total por moneda (nunca se suman monedas distintas). */
export function saldoDeContacto(saldos: readonly SaldoPendiente[], contactId: string) {
  const pedidos = saldos.filter((s) => s.contactId === contactId);
  if (pedidos.length === 0) return null;
  const porMoneda = new Map<string, number>();
  for (const s of pedidos) porMoneda.set(s.currency, (porMoneda.get(s.currency) ?? 0) + s.saldoMinor);
  return { totales: [...porMoneda].map(([currency, saldoMinor]) => ({ currency, saldoMinor })), pedidos };
}
