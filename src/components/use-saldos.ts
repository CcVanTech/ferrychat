"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { SaldoPendiente } from "@/lib/saldos";

/* Una sola lista compartida: barra, chats, hilo y panel preguntan lo mismo. */
const VACIO: SaldoPendiente[] = [];
let saldos: SaldoPendiente[] = VACIO;
let enVuelo = false;
let repetir = false;
let apagado = false;
const oyentes = new Set<() => void>();

export async function refrescarSaldos(): Promise<void> {
  if (apagado || typeof window === "undefined") return;
  if (enVuelo) { repetir = true; return; }
  enVuelo = true;
  try {
    const r = await fetch("/api/orders/saldos");
    // 404 = el módulo de pedidos está apagado: no se vuelve a preguntar.
    if (r.status === 404) apagado = true;
    if (r.ok) {
      const d = (await r.json()) as { saldos?: SaldoPendiente[] };
      saldos = d.saldos ?? VACIO;
      oyentes.forEach((f) => f());
    }
  } catch {
    /* sin red: se conserva lo último visto */
  } finally {
    enVuelo = false;
    if (repetir) { repetir = false; void refrescarSaldos(); }
  }
}

function suscribir(f: () => void) {
  oyentes.add(f);
  return () => { oyentes.delete(f); };
}

export function useSaldos(activo = true): SaldoPendiente[] {
  const lista = useSyncExternalStore(suscribir, () => saldos, () => VACIO);
  useEffect(() => {
    if (!activo) return;
    void refrescarSaldos();
    const alVolver = () => void refrescarSaldos();
    const t = setInterval(alVolver, 60_000);
    window.addEventListener("focus", alVolver);
    return () => { clearInterval(t); window.removeEventListener("focus", alVolver); };
  }, [activo]);
  return activo ? lista : VACIO;
}
