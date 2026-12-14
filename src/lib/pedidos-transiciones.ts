/**
 * 080 — Reglas puras de transición de estado de un pedido.
 *
 * A borrador se llega desde confirmado («Volver a borrador», repone stock)
 * o desde cancelado («Reabrir», el stock ya se repuso al cancelar).
 * Un entregado no sale de su estado.
 */
export type EstadoPedido = "borrador" | "confirmado" | "preparando" | "entregado" | "cancelado";

export const TRANSICIONES: Record<EstadoPedido, readonly EstadoPedido[]> = {
  borrador: ["confirmado", "cancelado"],
  confirmado: ["preparando", "cancelado", "borrador"],
  preparando: ["entregado", "cancelado"],
  entregado: [],
  cancelado: ["borrador"],
};

export function puedeTransicionar(desde: EstadoPedido, hacia: EstadoPedido): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

/**
 * Un pedido puede confirmarse varias veces (volver a borrador o reabrir →
 * confirmar). La llave de idempotencia de cada movimiento de inventario lleva
 * el número de ciclo para no chocar con la del ciclo anterior; el primero
 * conserva la forma original.
 */
export function claveDeCiclo(base: string, ciclo: number): string {
  return ciclo <= 0 ? base : `${base}:c${ciclo}`;
}
