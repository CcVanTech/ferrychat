import { canConfigure } from "@/lib/auth/roles";
import { z } from "zod";

/**
 * 086 — Cobro de un pedido derivado de sus abonos. Nada de esto se guarda: el
 * estado y el saldo salen siempre de los abonos NO anulados.
 */

export type EstadoDeCobro = "pendiente" | "abonado" | "pagado";
export const ETIQUETA_COBRO: Record<EstadoDeCobro, string> = {
  pendiente: "Pendiente", abonado: "Abonado", pagado: "Pagado",
};
export const ESTADOS_CON_COBRO = ["confirmado", "preparando", "entregado"] as const;
export function admiteCobro(estado: string): boolean {
  return ESTADOS_CON_COBRO.some((permitido) => permitido === estado);
}

// PROVISIONAL PROV-02
export function puedeAnularAbono(rol: string | null | undefined): boolean {
  return canConfigure(rol);
}

export const claveDeAbonoSchema = z.string().trim().min(1).max(200);
export const pedidoDeCobroSchema = z.object({ id: z.string().min(1).max(100) });
export const abonoDePedidoSchema = pedidoDeCobroSchema.extend({ paymentId: z.string().min(1).max(100) });
export const registrarAbonoSchema = z.strictObject({
  amountMinor: z.number().int("El importe debe ser un entero en unidades menores.")
    .positive("El importe debe ser positivo.").max(Number.MAX_SAFE_INTEGER),
  method: z.string().regex(/^[a-z0-9_]{1,40}$/, "Forma de pago inválida."),
  reference: z.string().trim().max(200).optional(),
  paidAt: z.iso.datetime({ offset: true }).transform((s) => new Date(s)).optional(),
  idempotencyKey: claveDeAbonoSchema.optional(),
});
export const anularAbonoSchema = z.strictObject({
  reason: z.string().trim().min(1, "Escribe el motivo de la anulación.").max(300),
});

export const CAMBIO_DE_COBRO = "ferrychat:cambio-de-cobro";
// PROVISIONAL PROV-01
export const MENSAJE_ABONOS_ACTIVOS = "No se puede volver a borrador mientras el pedido tenga abonos activos.";

/** El CRM trabaja con dos decimales: no redondear ni interpretar separadores de miles. */
export function importeDeAbono(texto: string): number | null {
  const partes = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (!partes) return null;
  const minor = Number(`${partes[1]}${(partes[2] ?? "").padEnd(2, "0")}`);
  return importeValido(minor) ? minor : null;
}

export type AbonoDto = {
  id: string; amountMinor: number; method: string; reference: string | null;
  paidAt: string; voidedAt: string | null; voidReason: string | null;
};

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
