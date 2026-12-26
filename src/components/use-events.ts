"use client";

import { useEffect, useRef } from "react";
import { esperaReintento } from "@/lib/avisos-sistema";
import { crearHub, type Hub } from "@/lib/sse-compartido";
import { registrarConexion } from "./estado-conexion";

export type EventHandlers = {
  onMessageNew?: (data: { conversationId: string; message: unknown }) => void;
  onMessageStatus?: (data: {
    conversationId: string;
    messageId: string;
    status: string;
    /** Motivo, presente solo cuando status = "failed". */
    error?: string | null;
  }) => void;
  /** 044 — El adjunto de un mensaje terminó de descargarse (o falló). */
  onMessageMedia?: (data: {
    conversationId: string;
    messageId: string;
    media: unknown;
  }) => void;
  /** 074 — Se editó un mensaje (texto o pie). */
  onMessageUpdated?: (data: {
    conversationId: string;
    messageId: string;
    text: string | null;
    caption: string | null;
    editedAt: string;
    originalText: string | null;
  }) => void;
  onConversationUpdated?: (data: { conversation: unknown }) => void;
  /** 026 */
  onConversationDeleted?: (data: {
    conversationId: string;
    contactId: string;
    contactDeleted: boolean;
  }) => void;
  onLabRun?: (data: {
    runId: string;
    status: string;
    progress: { done: number; total: number };
    score?: number | null;
  }) => void;
  /** 050 — Una nota interna nueva o borrada en una conversación. */
  onNoteNew?: (data: { conversationId: string; note: unknown }) => void;
  onNoteDeleted?: (data: { conversationId: string; noteId: string }) => void;
  /** 072 — Cambiaron las reacciones de un mensaje. */
  onReactionUpdated?: (data: {
    conversationId: string;
    messageId: string;
    reactions: unknown;
  }) => void;
  /** 015 — Algo cambió en la agenda (también cuando agenda la IA). */
  onBookingUpdated?: (data: { bookingId: string }) => void;
  /** 120 — Cambió un trato del Pipeline (creado, movido, editado o retirado). */
  onPipelineUpdated?: (data: {
    leadId: string;
    stageId: string | null;
    contactId: string;
    motivo: "creado" | "movido" | "editado" | "retirado";
  }) => void;
  /** Se llama tras RECONECTAR (no en la conexión inicial): catch-up con refetch. */
  onReconnect?: () => void;
};

let hub: Hub | null = null;

/** La única conexión de la pestaña (se crea al primer uso en el navegador). */
function hubCompartido(): Hub {
  hub ??= crearHub({
    crearFuente: () => new EventSource("/api/events") as never,
    accesoDenegado: async () => {
      const res = await fetch("/api/events", { method: "HEAD", cache: "no-store" });
      return res.status === 401 || res.status === 403;
    },
    esperaReintento,
    registrarConexion,
    entorno: {
      escuchar(evento, fn) {
        if (evento === "visible") {
          const f = () => {
            if (document.visibilityState === "visible") fn();
          };
          document.addEventListener("visibilitychange", f);
          return () => document.removeEventListener("visibilitychange", f);
        }
        window.addEventListener(evento, fn);
        return () => window.removeEventListener(evento, fn);
      },
    },
  });
  return hub;
}

/**
 * Solo para pruebas: descarta el hub compartido para empezar de cero. El hub se
 * cierra solo al irse su último suscriptor; esto no toca una fuente abierta.
 */
export function reiniciarHubParaPruebas(): void {
  hub = null;
}

/**
 * Suscripción SSE de la bandeja (contrato sse.md). Todos los usuarios del hook
 * en la pestaña comparten UNA conexión (`src/lib/sse-compartido.ts`): se abre
 * con el primero y se cierra con el último. El servidor no garantiza replay,
 * así que al reconectar el consumidor debe refetch con `since=` (onReconnect).
 *
 * 056 · D6 — `EventSource` se rinde para siempre si el servidor responde con
 * error (401, 502…): el hub lo reabre con espera creciente, y en el momento al
 * volver la red o la página al frente. El estado se reporta a la banda «sin
 * conexión» (D5).
 */
export function useEvents(handlers: EventHandlers, habilitado = true): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(
    () => habilitado ? hubCompartido().suscribir(() => handlersRef.current as never) : undefined,
    [habilitado]
  );
}
