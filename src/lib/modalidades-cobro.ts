import { z } from "zod";
import { folioPedido } from "@/lib/eventos-hilo";
import { esEnvioElegible, type EstadoDeEnvio } from "@/lib/envios";
import { cobroPorRevisar, type PedidoParaRevisar } from "@/lib/seguimiento-cobro";

export const modalidadDeCobroSchema = z.enum(["anticipado", "credito", "contraentrega"]);
export type ModalidadDeCobro = z.infer<typeof modalidadDeCobroSchema>;

export const ajusteModalidadDeCobroSchema = z.strictObject({
  modalidadPredeterminada: modalidadDeCobroSchema,
});
export const cambioModalidadDeCobroSchema = z.strictObject({
  modalidad: modalidadDeCobroSchema,
});
/** Responsable explícito del aviso interno de crédito; `null` lo quita. */
export const responsableCobroSchema = z.strictObject({
  responsableMiembroId: z.string().trim().min(1).max(100).nullable(),
});

export const OPCIONES_DE_COBRO = modalidadDeCobroSchema.options;
export const ETIQUETA_MODALIDAD_COBRO: Record<ModalidadDeCobro, string> = {
  anticipado: "Pago anticipado",
  credito: "Crédito",
  contraentrega: "Contraentrega",
};

/** Solo al crear. Un pedido ya guardado no vuelve a heredar el ajuste. */
export function modalidadAlCrearPedido(
  elegida: ModalidadDeCobro | undefined,
  predeterminada: ModalidadDeCobro | null,
): ModalidadDeCobro | null {
  return elegida ?? predeterminada;
}

type PedidoParaDespacho = {
  status: string;
  deliveryType: string;
  shipmentState: EstadoDeEnvio;
  modalidad: ModalidadDeCobro | null;
  saldoMinor: number;
};

export const MENSAJE_DESPACHO_CON_SALDO = "Registra el pago completo antes de marcar el envío «En camino».";

/** Hasta tres folios del lote y el resto resumido; nunca importes (Bodega también lee el aviso). */
export function foliosQueBloquean(orderIds: readonly string[]): string {
  const mostrados = orderIds.slice(0, 3).map(folioPedido);
  const restantes = orderIds.length - mostrados.length;
  return restantes > 0 ? `${mostrados.join(", ")} y ${restantes} más` : mostrados.join(", ");
}

/** Rechazo 409 `pago_anticipado_pendiente`: nombra los folios que impiden el lote, sin importes. */
export function mensajeDespachoConSaldo(orderIds: readonly string[]): string {
  if (orderIds.length === 0) return MENSAJE_DESPACHO_CON_SALDO;
  const pronombre = orderIds.length === 1 ? "marcarlo" : "marcarlos";
  return `No se cambió ningún envío. Registra el pago completo de ${foliosQueBloquean(orderIds)} para ${pronombre} «En camino».`;
}

/** Guarda adicional: no sustituye la comprobación previa de elegibilidad 092. */
export function bloqueoAlDespachar(
  pedido: PedidoParaDespacho,
  destino: EstadoDeEnvio | undefined,
): "pago_anticipado_pendiente" | null {
  if (destino !== "en_camino" || pedido.shipmentState === "en_camino") return null;
  if (pedido.modalidad !== "anticipado" || !esEnvioElegible(pedido)) return null;
  if (!Number.isSafeInteger(pedido.saldoMinor) || pedido.saldoMinor < 0) {
    throw new RangeError("El saldo de despacho debe ser un entero no negativo.");
  }
  return pedido.saldoMinor > 0 ? "pago_anticipado_pendiente" : null;
}

export type AvisoInternoDeCobro = { tipo: "cobro_por_revisar"; pedidoId: string };

/** Proyección del pendiente 095; no notifica ni agrega datos de contacto/cobro. */
export function avisoInternoDeCobro(
  pedido: PedidoParaRevisar & {
    id: string; modalidad: ModalidadDeCobro | null; responsableMiembroId: string | null;
  },
  destinatario: { miembroId: string; puedeVerPedidoEnOrganizacion: boolean },
  hoy: string,
): AvisoInternoDeCobro | null {
  if (pedido.modalidad !== "credito" || !destinatario.puedeVerPedidoEnOrganizacion) return null;
  if (!destinatario.miembroId || pedido.responsableMiembroId !== destinatario.miembroId) return null;
  if (!cobroPorRevisar(pedido, hoy)) return null;
  return { tipo: "cobro_por_revisar", pedidoId: pedido.id };
}
