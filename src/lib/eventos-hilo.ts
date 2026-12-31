/**
 * 054 — Los eventos que se pintan en el hilo (cambios de etapa y el traspaso a
 * una persona): el DTO y su texto. Puro, para probarlo sin servidor.
 */
import { LOSS_REASON_LABEL, type LossReason, type StageChangeSource } from "./types";

export type EventoHiloDto = {
  id: string;
  tipo: "etapa" | "traspaso" | "vuelta" | "pedido";
  texto: string;
  createdAt: string;
  /** 135 — Solo cambios de pedido: su clase, para elegir ícono sin leer el texto. */
  cambio?: string;
};

export type IconoDePedido = "pedido" | "abono" | "reverso" | "entrega";

const ICONO_DE_CAMBIO: Record<string, IconoDePedido> = {
  abono_registrado: "abono",
  abono_anulado: "reverso",
  devolucion_registrada: "reverso",
  devolucion_anulada: "reverso",
  direccion: "entrega",
  fecha: "entrega",
  tipo: "entrega",
};

/** 135 — Qué ícono lleva un evento de pedido. Sin clase (un estado) o desconocida: el del pedido. */
export function iconoDePedido(cambio?: string | null): IconoDePedido {
  return (cambio && Object.hasOwn(ICONO_DE_CAMBIO, cambio) && ICONO_DE_CAMBIO[cambio]) || "pedido";
}

/**
 * Por qué la IA dejó de contestar, con las palabras del panel del contacto.
 * `hostilidad` faltaba allá: se agrega aquí y el panel lo usa.
 */
export const HANDOFF_LABELS: Record<string, string> = {
  cliente: "El cliente pidió un humano",
  modelo: "El agente decidió escalar",
  error: "Error del proveedor de IA",
  ventana: "Ventana de 24h cerrada",
  hostilidad: "El cliente se puso agresivo y el agente se retiró",
  manual_reply: "Respondió una persona del equipo — IA en pausa",
  sin_respuesta: "El agente no logró contestar — atiéndelo tú",
};

/** D1 — «Pasó a Interesado · por Ana», «Entró al embudo en Nuevo»… */
export function textoEventoEtapa(
  e: {
    fromStageName: string | null;
    toStageName: string;
    lossReason: LossReason | string | null;
    source: StageChangeSource | string;
    actorNombre: string | null;
  },
  /** 2.2 — Con el módulo de agente sin activar no se menciona «el agente». */
  agenteIa = true
): string {
  const base = e.fromStageName === null ? `Entró al embudo en ${e.toStageName}` : `Pasó a ${e.toStageName}`;
  const motivo =
    e.lossReason && e.lossReason in LOSS_REASON_LABEL
      ? ` · ${LOSS_REASON_LABEL[e.lossReason as LossReason]}`
      : "";
  const quien = e.actorNombre
    ? ` · por ${e.actorNombre}`
    : e.source === "bot" && agenteIa
      ? " · por el agente"
      : "";
  return `${base}${motivo}${quien}`;
}

/** D1 — «La IA se pausó: el cliente pidió un humano». */
export function textoTraspaso(motivo: string | null, agenteIa = true): string {
  if (!agenteIa) {
    if (motivo === "cliente") return "El cliente pidió una persona";
    if (motivo === "manual_reply") return "Respondió una persona del equipo";
    return "La conversación pasó a una persona";
  }
  const etiqueta = motivo ? HANDOFF_LABELS[motivo] : undefined;
  if (!etiqueta) return "La IA se pausó";
  return `La IA se pausó: ${etiqueta.charAt(0).toLowerCase()}${etiqueta.slice(1)}`;
}

/**
 * 076 — «La IA volvió a atender (24 h sin respuesta del equipo)» o
 * «… (terminó la pausa)». Lo que el dueño necesita leer es POR QUÉ volvió sola.
 */
export function textoVuelta(motivo: string, horas: number | null, agenteIa = true): string {
  if (!agenteIa) return "La conversación se reabrió";
  if (motivo === "sin_equipo" && horas) {
    return `La IA volvió a atender (${horas} h sin respuesta del equipo)`;
  }
  if (motivo === "pausa_vencida") return "La IA volvió a atender (terminó la pausa)";
  return "La IA volvió a atender";
}

/** Folio legible de un pedido: «ord_ab12cd» → «PED-AB12CD». */
export function folioPedido(orderId: string): string {
  const i = orderId.indexOf("_");
  return `PED-${(i >= 0 ? orderId.slice(i + 1) : orderId).toUpperCase()}`;
}

const ESTADO_PEDIDO: Record<string, string> = {
  borrador: "creado",
  confirmado: "confirmado",
  preparando: "preparando",
  entregado: "entregado",
  cancelado: "cancelado",
};

/**
 * 080 — Eventos de pedido en el hilo. Solo dice QUÉ pasó y quién: nunca el
 * texto de la dirección ni de la nota (PII).
 */
export function textoEventoPedido(e: {
  folio: string;
  actorNombre: string | null;
  estadoAnterior?: string | null;
  estado?: string;
  cambio?: "direccion" | "fecha" | "nota" | "tipo" | "lineas" | string;
}): string {
  let base: string;
  if (e.estado === "borrador" && e.estadoAnterior === "confirmado") base = `Pedido ${e.folio} vuelto a borrador`;
  else if (e.estado === "borrador" && e.estadoAnterior === "cancelado") base = `Pedido ${e.folio} reabierto`;
  else if (e.estado) base = `Pedido ${e.folio} ${ESTADO_PEDIDO[e.estado] ?? e.estado}`;
  else if (e.cambio === "abono_registrado") return `Abono registrado en el pedido ${e.folio}`;
  else if (e.cambio === "abono_anulado") return `Abono anulado en el pedido ${e.folio}`;
  else if (e.cambio === "devolucion_registrada") return `Devolución registrada en el pedido ${e.folio}`;
  else if (e.cambio === "devolucion_anulada") return `Devolución anulada en el pedido ${e.folio}`;
  else if (e.cambio === "direccion") base = `Dirección del pedido ${e.folio} cambiada`;
  else if (e.cambio === "fecha") base = `Fecha de entrega del pedido ${e.folio} cambiada`;
  else if (e.cambio === "nota") base = `Nota del pedido ${e.folio} actualizada`;
  else if (e.cambio === "tipo") base = `Tipo del pedido ${e.folio} cambiado`;
  else if (e.cambio === "responsable_cobro") base = `Responsable de cobro del pedido ${e.folio} cambiado`;
  else if (e.cambio === "modalidad") base = `Modalidad de cobro del pedido ${e.folio} cambiada`;
  else base = `Renglones del pedido ${e.folio} actualizados`;
  return e.actorNombre ? `${base} · por ${e.actorNombre}` : base;
}
