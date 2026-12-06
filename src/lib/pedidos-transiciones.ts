/**
 * 080 — Reglas puras de transición de estado de un pedido.
 *
 * `cancelado → borrador` («Reabrir como borrador») es la única salida de un
 * cancelado y solo existe desde ahí: un entregado no se reabre ni se cancela.
 * Reabrir no mueve stock: cancelar ya lo repuso, y confirmar de nuevo vuelve
 * a descontarlo por el flujo normal.
 */
export type EstadoPedido = "borrador" | "confirmado" | "preparando" | "entregado" | "cancelado";

export const TRANSICIONES: Record<EstadoPedido, readonly EstadoPedido[]> = {
  borrador: ["confirmado", "cancelado"],
  confirmado: ["preparando", "cancelado"],
  preparando: ["entregado", "cancelado"],
  entregado: [],
  cancelado: ["borrador"],
};

export function puedeTransicionar(desde: EstadoPedido, hacia: EstadoPedido): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

/**
 * Un pedido puede confirmarse y cancelarse varias veces (cancelar → reabrir →
 * confirmar). La llave de idempotencia de cada movimiento de inventario lleva
 * el número de ciclo para no chocar con la del ciclo anterior; el primero
 * conserva la forma original.
 */
export function claveDeCiclo(base: string, ciclo: number): string {
  return ciclo <= 0 ? base : `${base}:c${ciclo}`;
}
