"use client";

import { useSyncExternalStore } from "react";
import type { Channel } from "@/lib/channels";
import type { ClienteEsperando } from "@/lib/esperando";

/**
 * 113 — El resumen de la Bandeja, una sola vez por pestaña.
 *
 * El menú lo pide a `GET /api/conversations/resumen` con y sin la Bandeja
 * abierta y lo publica aquí: el resto de la pantalla (las pestañas, los
 * contadores por canal y «Esperando») lee los mismos números del servidor en
 * vez de contarlos sobre la lista completa. Si la petición falla se conserva
 * el último resumen bueno (nunca se pinta un 0 de relleno).
 */

export type ResumenBandejaDto = {
  noLeidos: number;
  chatsSinLeer: number;
  total: number;
  porCanal: Partial<Record<Channel, number>>;
  esperando: {
    total: number;
    masAntiguoDesde: string | null;
    clientes: ClienteEsperando[];
  };
};

const EVENTO_RECONCILIAR = "ferrychat:reconciliar-resumen";

let ultimo: ResumenBandejaDto | null = null;
const oyentes = new Set<() => void>();
/** Conversaciones ya descontadas al abrirlas, hasta que el servidor confirme. */
const leidos = new Set<string>();

function avisar(): void {
  for (const o of oyentes) o();
}

/** El menú avisa que tiene un resumen nuevo del servidor. */
export function publicarResumen(resumen: ResumenBandejaDto): void {
  ultimo = resumen;
  leidos.clear();
  avisar();
}

export function resumenVigente(): ResumenBandejaDto | null {
  return ultimo;
}

function suscribir(o: () => void): () => void {
  oyentes.add(o);
  return () => oyentes.delete(o);
}

export function useResumen(): ResumenBandejaDto | null {
  return useSyncExternalStore(suscribir, () => ultimo, () => null);
}

/**
 * Marcar leído se ve enseguida en el contador; después el menú reconcilia con
 * el resumen del servidor (un fallo de red devuelve el número real).
 */
export function marcarLeidoEnResumen(conversacionId: string, unreadCount: number): void {
  if (!ultimo || unreadCount <= 0 || leidos.has(conversacionId)) return;
  leidos.add(conversacionId);
  ultimo = {
    ...ultimo,
    noLeidos: Math.max(0, ultimo.noLeidos - unreadCount),
    chatsSinLeer: Math.max(0, ultimo.chatsSinLeer - 1),
  };
  avisar();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_RECONCILIAR));
}

/** El menú escucha cuando una fila pide reconciliar el resumen. */
export function alPedirReconciliarResumen(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENTO_RECONCILIAR, cb);
  return () => window.removeEventListener(EVENTO_RECONCILIAR, cb);
}

/** Solo para pruebas: descarta el resumen compartido. */
export function reiniciarResumenParaPruebas(): void {
  ultimo = null;
  leidos.clear();
  avisar();
}
