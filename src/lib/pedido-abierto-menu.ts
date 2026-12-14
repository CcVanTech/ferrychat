import { folioPedido, puedeCancelar, type EstadoPedido } from "@/lib/pedidos-ui";

/**
 * Lo que el detalle de un pedido ofrece al menú ⋮ del panel mientras está
 * abierto y cargado. Vive solo mientras el detalle lo registra: al cambiar de
 * pedido, volver a la lista, cargar de nuevo o cambiar de estado se retira.
 */
export type RegistroPedidoDetalle = {
  orderId: string;
  /** Folio completo del pedido abierto (PED-XXXXXXXX). */
  folio: string;
  /** true mientras hay una petición en curso: la acción no debe poder repetirse. */
  deshabilitado: boolean;
  onCancelar: () => void;
};

export type RegistroPedidoAbierto = RegistroPedidoDetalle & { contactId: string };

/** null salvo que el pedido esté cargado y su estado permita cancelar (misma regla que el servidor). */
export function registroMenuPedido(a: {
  id: string; estado: EstadoPedido | undefined; deshabilitado: boolean; onCancelar: () => void;
}): RegistroPedidoDetalle | null {
  if (!a.estado || !puedeCancelar(a.estado)) return null;
  return { orderId: a.id, folio: folioPedido(a.id), deshabilitado: a.deshabilitado, onCancelar: a.onCancelar };
}

/** El registro solo vale para el contacto y la pestaña que están a la vista. */
export function registroVigente(
  registro: RegistroPedidoAbierto | null, contactId: string, pestana: string,
): RegistroPedidoAbierto | null {
  return registro && registro.contactId === contactId && pestana === "pedidos" ? registro : null;
}

/** Cambia cuando cambia el ámbito del menú (contacto, pestaña o pedido abierto): el menú abierto se cierra. */
export function alcanceMenu(contactId: string, pestana: string, registro: RegistroPedidoAbierto | null): string {
  return `${contactId}|${pestana}|${registro?.orderId ?? ""}`;
}
