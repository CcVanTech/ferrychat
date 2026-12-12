import type { EstadoPedido } from "@/lib/pedidos-transiciones";

/**
 * Qué campos de un pedido se pueden editar según su estado (función pura).
 * borrador: todo · confirmado/preparando: dirección y nota (el tipo no) ·
 * entregado/cancelado: solo lectura. Sin excepciones por rol por ahora.
 */
export type CampoEditable = "deliveryType" | "deliveryAddress" | "note" | "lines";

const EDITABLES: Record<EstadoPedido, readonly CampoEditable[]> = {
  borrador: ["deliveryType", "deliveryAddress", "note", "lines"],
  confirmado: ["deliveryAddress", "note"],
  preparando: ["deliveryAddress", "note"],
  entregado: [],
  cancelado: [],
};

export function camposEditables(estado: EstadoPedido): readonly CampoEditable[] {
  return EDITABLES[estado];
}

export function esSoloLectura(estado: EstadoPedido): boolean {
  return EDITABLES[estado].length === 0;
}

/** Campos pedidos que el estado no permite tocar (vacío = todo permitido). */
export function camposNoPermitidos(
  estado: EstadoPedido,
  pedidos: readonly CampoEditable[]
): CampoEditable[] {
  const ok = EDITABLES[estado];
  return pedidos.filter((c) => !ok.includes(c));
}
