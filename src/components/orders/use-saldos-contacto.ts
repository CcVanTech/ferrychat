"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  aplicarLecturaSaldos, aplicarPaginaSaldos, crearTurnosDeSaldos, leerSaldosDe, saldosDe, saldosSinDeuda,
  type SaldosEstado,
} from "@/lib/saldos-contacto";

/** Lo que las superficies de pedidos reciben para mostrar y reintentar los saldos de un contacto. */
export type SaldosVista = {
  estado: SaldosEstado;
  /** Relee la primera página; nunca lanza (un fallo queda en `estado.error`). */
  recargar: () => Promise<void>;
  /** Pide la página siguiente cuando `estado.hayMas`. */
  verMas: () => Promise<void>;
  cargandoMas: boolean;
};

/** Para conversaciones de prueba: no hay cobro, nada que consultar ni mostrar. */
export const saldosVistaSinDeuda = (contactId: string): SaldosVista => ({
  estado: saldosSinDeuda(contactId), recargar: async () => {}, verMas: async () => {}, cargandoMas: false,
});

/**
 * Saldos de UN contacto, independientes de la lista de pedidos (una falla o demora
 * aquí no bloquea la lectura normal de pedidos). Las lecturas se numeran y se
 * descartan si llegan tarde o si el contacto ya cambió.
 */
export function useSaldosContacto(contactId: string, habilitado = true): SaldosVista {
  const [guardado, setGuardado] = useState<SaldosEstado | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const turnos = useRef(crearTurnosDeSaldos());

  // Cambiar de contacto invalida lo que siga en vuelo (incluso si luego se vuelve al anterior).
  useEffect(() => { turnos.current.abrir(); setCargandoMas(false); }, [contactId]);

  const recargar = useCallback(async () => {
    if (!habilitado) return;
    const turno = turnos.current.abrir();
    const lectura = await leerSaldosDe(contactId);
    if (!turnos.current.vigente(turno)) return;
    setGuardado((prev) => aplicarLecturaSaldos(prev, contactId, lectura));
  }, [contactId, habilitado]);

  const estado = saldosDe(guardado, contactId);
  const siguiente = estado.siguiente;
  const verMas = useCallback(async () => {
    if (!habilitado || !siguiente) return;
    const turno = turnos.current.actual();
    setCargandoMas(true);
    const lectura = await leerSaldosDe(contactId, siguiente);
    if (!turnos.current.vigente(turno)) return; // otra lectura o contacto tomó el relevo
    setGuardado((prev) => aplicarPaginaSaldos(prev, contactId, lectura));
    setCargandoMas(false);
  }, [contactId, habilitado, siguiente]);

  return { estado, recargar, verMas, cargandoMas };
}
