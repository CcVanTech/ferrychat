/**
 * 086 — Cobro de un pedido derivado de sus abonos. Nada de esto se guarda: el
 * estado y el saldo salen siempre de los abonos NO anulados.
 */

export type EstadoDeCobro = "pendiente" | "abonado" | "pagado";

export type AbonoParaCobro = {
  amountMinor: number;
  /** Con fecha (o `true`) el abono está anulado y no cuenta. */
  voidedAt?: Date | string | null;
};

export type ResumenDeCobro = {
  pagadoMinor: number;
  /** Lo que falta por cobrar; nunca negativo (un sobrepago se queda en 0). */
  saldoMinor: number;
  estado: EstadoDeCobro;
};

function importeValido(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0;
}

/**
 * Ignora abonos anulados y los importes inválidos (no enteros, cero, negativos,
 * NaN). Con total 0 y sin abonos el pedido no debe nada: queda «pendiente».
 */
export function resumenDeCobro(totalMinor: number, abonos: readonly AbonoParaCobro[]): ResumenDeCobro {
  const total = Number.isSafeInteger(totalMinor) && totalMinor > 0 ? totalMinor : 0;
  let pagadoMinor = 0;
  for (const abono of abonos) {
    if (abono.voidedAt) continue;
    if (!importeValido(abono.amountMinor)) continue;
    pagadoMinor += abono.amountMinor;
  }
  const saldoMinor = Math.max(0, total - pagadoMinor);
  const estado: EstadoDeCobro =
    pagadoMinor <= 0 ? "pendiente" : total > 0 && pagadoMinor >= total ? "pagado" : "abonado";
  return { pagadoMinor, saldoMinor, estado };
}
