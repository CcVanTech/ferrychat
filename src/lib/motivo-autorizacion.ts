/** 117 — Regla única del motivo de autorización (precio normal y descuento bajo costo). */
export const MOTIVO_AUTORIZACION_MIN = 3;
export const MOTIVO_AUTORIZACION_MAX = 200;
export const MENSAJE_MOTIVO_AUTORIZACION = "Escribe un motivo breve (3 a 200 caracteres) para autorizar.";

export function normalizarMotivoAutorizacion(motivo: string | null | undefined): string {
  return (motivo ?? "").trim();
}

export function motivoAutorizacionValido(motivo: string | null | undefined): boolean {
  const limpio = normalizarMotivoAutorizacion(motivo);
  return limpio.length >= MOTIVO_AUTORIZACION_MIN && limpio.length <= MOTIVO_AUTORIZACION_MAX;
}
