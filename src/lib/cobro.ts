/**
 * Cobro y abonos de un pedido. Puro: la ruta y la pantalla solo preguntan.
 * Dinero siempre en enteros de la unidad menor (centavos), nunca decimales.
 */

export const METODOS_COBRO = ["efectivo", "transferencia", "tarjeta"] as const;
export type MetodoCobro = (typeof METODOS_COBRO)[number];

export const ETIQUETA_METODO: Record<MetodoCobro, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
};

export type EstadoCobro = "pendiente" | "abono" | "pagado";

export const ETIQUETA_ESTADO_COBRO: Record<EstadoCobro, string> = {
  pendiente: "Pendiente",
  abono: "Abono parcial",
  pagado: "Pagado",
};

/** Un abono tal como lo guarda la base; los anulados no cuentan. */
export type AbonoCobro = { amountMinor: number; voidedAt: Date | string | null };

export type ResumenCobro = {
  totalMinor: number;
  pagadoMinor: number;
  saldoMinor: number;
  estado: EstadoCobro;
};

export function resumenDeCobro(totalMinor: number, abonos: AbonoCobro[]): ResumenCobro {
  const pagadoMinor = abonos.reduce((s, a) => (a.voidedAt ? s : s + a.amountMinor), 0);
  const saldoMinor = Math.max(totalMinor - pagadoMinor, 0);
  const estado: EstadoCobro =
    pagadoMinor <= 0 ? "pendiente" : totalMinor > 0 && saldoMinor === 0 ? "pagado" : "abono";
  return { totalMinor, pagadoMinor, saldoMinor, estado };
}

export type RechazoAbono = "monto_invalido" | "supera_saldo" | "pedido_sin_confirmar" | "pedido_cancelado";

/** Mensajes para quien registra el abono (español claro, sin jerga). */
export const MENSAJE_RECHAZO_ABONO: Record<RechazoAbono, string> = {
  monto_invalido: "El monto debe ser mayor que cero.",
  supera_saldo: "El abono es mayor que el saldo pendiente.",
  pedido_sin_confirmar: "Confirma el pedido antes de registrar un cobro.",
  pedido_cancelado: "El pedido está cancelado: no admite cobros.",
};

/** ¿Se puede registrar este abono ahora? `null` = sí. */
export function rechazoDeAbono(
  estadoPedido: string,
  resumen: ResumenCobro,
  amountMinor: number
): RechazoAbono | null {
  if (estadoPedido === "cancelado") return "pedido_cancelado";
  if (estadoPedido === "borrador") return "pedido_sin_confirmar";
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return "monto_invalido";
  if (amountMinor > resumen.saldoMinor) return "supera_saldo";
  return null;
}

/** "12,50" o "12.5" → 1250 centavos; `null` si no es un monto válido. */
export function aCentavos(texto: string): number | null {
  const limpio = texto.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const [entero = "0", decimales = ""] = limpio.split(".");
  return Number(entero) * 100 + Number(decimales.padEnd(2, "0"));
}
