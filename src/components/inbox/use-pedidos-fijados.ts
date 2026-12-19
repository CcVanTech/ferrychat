"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  CLAVE_PEDIDOS_FIJADOS, alternarFijado, guardarFijadosEn, leerFijadosDeTexto, prepararParaGuardar,
} from "@/lib/pedidos-fijados";

/**
 * 083 — Una sola preferencia de fijados para todas las listas del panel
 * (pedidos actuales, lista e historial): fijar en una se ve en la otra. Vive
 * en `localStorage`; si el almacenamiento falla queda en memoria, solo en esta
 * pestaña.
 */

const VACIO: string[] = [];
const oyentes = new Set<() => void>();
let enMemoria: string[] | null = null;
let ultimoCrudo: string | null | undefined;
let ultimoValor: string[] = VACIO;

function almacen(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function instantanea(): string[] {
  if (enMemoria) return enMemoria;
  let crudo: string | null = null;
  try {
    crudo = almacen()?.getItem(CLAVE_PEDIDOS_FIJADOS) ?? null;
  } catch {
    crudo = null;
  }
  if (crudo !== ultimoCrudo) {
    ultimoCrudo = crudo;
    const leido = leerFijadosDeTexto(crudo);
    ultimoValor = leido.length ? leido : VACIO;
  }
  return ultimoValor;
}

function avisar() {
  oyentes.forEach((o) => o());
}

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  const alCambiar = (e: StorageEvent) => {
    if (e.key === null || e.key === CLAVE_PEDIDOS_FIJADOS) {
      enMemoria = null;
      oyente();
    }
  };
  if (typeof window !== "undefined") window.addEventListener("storage", alCambiar);
  return () => {
    oyentes.delete(oyente);
    if (typeof window !== "undefined") window.removeEventListener("storage", alCambiar);
  };
}

export function usePedidosFijados(): { fijados: readonly string[]; alternar: (id: string) => void } {
  const fijados = useSyncExternalStore(suscribir, instantanea, () => VACIO);
  const alternar = useCallback((id: string) => {
    const siguiente = prepararParaGuardar(alternarFijado(instantanea(), id));
    enMemoria = siguiente;
    const a = almacen();
    if (a) guardarFijadosEn(a, siguiente);
    avisar();
  }, []);
  return { fijados, alternar };
}
