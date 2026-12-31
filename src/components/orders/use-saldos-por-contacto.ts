"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CAMBIO_DE_COBRO } from "@/lib/cobro";
import { interpretarSaldosPorContacto, type SaldosPorContacto } from "@/lib/saldos-directorio";

const RESPALDO_MS = 60_000;
const NADIE: SaldosPorContacto = {};

export type SaldosDirectorio = {
  porContacto: SaldosPorContacto;
  /** La última lectura falló: no hay dato, que no es lo mismo que no haber deuda. */
  error: boolean;
  recargar: () => void;
};

/**
 * 134 — Una sola lectura por pantalla para todas las filas. Se relee al
 * registrar, anular, devolver o cancelar (`CAMBIO_DE_COBRO`), al volver a la
 * pestaña y cada minuto (lo que haga otra persona). Si falla, se descarta lo
 * anterior: un importe viejo no se enseña como cierto.
 */
export function useSaldosPorContacto(habilitado: boolean): SaldosDirectorio {
  const [estado, setEstado] = useState<{ porContacto: SaldosPorContacto; error: boolean }>({ porContacto: NADIE, error: false });
  const turno = useRef(0);

  const recargar = useCallback(async () => {
    if (!habilitado) return;
    const actual = ++turno.current;
    const r = await fetch("/api/orders/pending-balances?porContacto=1").catch(() => null);
    const datos = r?.ok ? interpretarSaldosPorContacto(await r.json().catch(() => null)) : null;
    if (actual !== turno.current) return;
    setEstado(datos ? { porContacto: datos, error: false } : { porContacto: NADIE, error: true });
  }, [habilitado]);

  useEffect(() => {
    if (!habilitado) return;
    const releer = () => { if (document.visibilityState !== "hidden") void recargar(); };
    void recargar();
    const reloj = setInterval(releer, RESPALDO_MS);
    window.addEventListener(CAMBIO_DE_COBRO, releer);
    document.addEventListener("visibilitychange", releer);
    return () => {
      turno.current++;
      clearInterval(reloj);
      window.removeEventListener(CAMBIO_DE_COBRO, releer);
      document.removeEventListener("visibilitychange", releer);
    };
  }, [habilitado, recargar]);

  return { ...(habilitado ? estado : { porContacto: NADIE, error: false }), recargar: () => void recargar() };
}
