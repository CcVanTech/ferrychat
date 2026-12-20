import { puedeTransicionar, type EstadoPedido } from "@/lib/pedidos-transiciones";

/**
 * Qué campos de un pedido se pueden editar según su estado (función pura).
 * borrador: todo · confirmado/preparando: dirección, fecha de entrega y nota (el tipo no) ·
 * entregado/cancelado: solo lectura. Sin excepciones por rol por ahora.
 */
export type CampoEditable =
  | "deliveryType" | "deliveryAddress" | "deliveryDate" | "deliveryAddressId" | "note" | "lines";

const EDITABLES: Record<EstadoPedido, readonly CampoEditable[]> = {
  borrador: ["deliveryType", "deliveryAddress", "deliveryDate", "deliveryAddressId", "note", "lines"],
  confirmado: ["deliveryAddress", "deliveryDate", "deliveryAddressId", "note"],
  preparando: ["deliveryAddress", "deliveryDate", "deliveryAddressId", "note"],
  entregado: [],
  cancelado: [],
};

export function camposEditables(estado: EstadoPedido): readonly CampoEditable[] {
  return EDITABLES[estado];
}

export function esSoloLectura(estado: EstadoPedido): boolean {
  return EDITABLES[estado].length === 0;
}

/** Recupera la edición de artículos y tipo sin pasar por una cancelación. */
export const puedeVolverABorrador = (estado: EstadoPedido): boolean =>
  estado === "confirmado" && puedeTransicionar(estado, "borrador");

/** Campos pedidos que el estado no permite tocar (vacío = todo permitido). */
export function camposNoPermitidos(
  estado: EstadoPedido,
  pedidos: readonly CampoEditable[]
): CampoEditable[] {
  const ok = EDITABLES[estado];
  return pedidos.filter((c) => !ok.includes(c));
}
