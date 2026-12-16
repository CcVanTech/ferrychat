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

/** Suma por contacto. Con monedas distintas se queda la del pedido más reciente. */
export function saldoDeContacto(saldos: readonly SaldoPendiente[], contactId: string) {
  const suyos = saldos.filter((s) => s.contactId === contactId);
  const primero = suyos[0];
  if (!primero) return null;
  const saldoMinor = suyos
    .filter((s) => s.currency === primero.currency)
    .reduce((t, s) => t + s.saldoMinor, 0);
  return { saldoMinor, currency: primero.currency, pedidos: suyos };
}
