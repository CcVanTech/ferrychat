import { z } from "zod";
import { admiteCobro, type ResumenDeCobro } from "@/lib/cobro";
import { esFechaValida } from "@/lib/pedidos-entrega";

/**
 * 095 — Reglas puras del recordatorio interno de cobro (sin React, red ni base).
 *
 * La fecha de seguimiento es una fecha civil `AAAA-MM-DD` sin hora ni zona, como
 * la de entrega (087). «Hoy» se calcula con el reloj local del navegador de quien
 * mira la pantalla (`fechaDeHoy` en `pedidos-entrega`); el servidor solo valida
 * que la fecha exista y que el pedido sea elegible con saldo pendiente.
 */

export const ETIQUETA_COBRO_POR_REVISAR = "Cobro por revisar";

export const fechaSeguimientoSchema = z
  .string()
  .refine(esFechaValida, "Fecha inválida (usa AAAA-MM-DD)");

export const MAX_NOTA_SEGUIMIENTO = 200;

/**
 * Cuerpo de `PATCH /api/orders/:id/payment-follow-up`: la fecha o `null` para
 * quitarla. 133 — `note` es interna: ausente la conserva, vacía la borra, y
 * quitar la fecha la borra siempre.
 */
export const seguimientoCobroSchema = z.strictObject({
  paymentFollowUpDate: fechaSeguimientoSchema.nullable(),
  note: z.string().trim()
    .max(MAX_NOTA_SEGUIMIENTO, `La nota admite hasta ${MAX_NOTA_SEGUIMIENTO} caracteres`)
    .nullable().optional(),
}).refine((v) => v.paymentFollowUpDate !== null || !v.note, {
  path: ["note"], message: "La nota necesita una fecha de seguimiento",
});

/** Mismas condiciones que el cobro: Confirmado, Preparando o Entregado y saldo positivo. */
export function seguimientoCobroElegible(
  estado: string,
  cobro: Pick<ResumenDeCobro, "saldoMinor">
): boolean {
  return admiteCobro(estado) && Number.isSafeInteger(cobro.saldoMinor) && cobro.saldoMinor > 0;
}

export type PedidoParaRevisar = {
  status: string;
  cobro: Pick<ResumenDeCobro, "saldoMinor">;
  paymentFollowUpDate?: string | null;
};

/**
 * ¿El pedido debe marcarse «Cobro por revisar»? Sí cuando es elegible, tiene
 * fecha válida y esa fecha es hoy o anterior (hoy inclusive, comparando fechas
 * civiles `AAAA-MM-DD`). Al pagarse o cancelarse deja de ser elegible: aunque
 * la fecha guardada se conserve, no marca.
 */
export function cobroPorRevisar(pedido: PedidoParaRevisar, hoy: string): boolean {
  if (!seguimientoCobroElegible(pedido.status, pedido.cobro)) return false;
  const fecha = pedido.paymentFollowUpDate;
  if (!fecha || !esFechaValida(fecha) || !esFechaValida(hoy)) return false;
  return fecha <= hoy;
}
