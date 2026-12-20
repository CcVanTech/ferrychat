"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  RETRASO_ESCRITURA_BORRADOR_MS, almacenBorradorPedido, borrarBorradorPedido, guardarBorradorPedido,
  leerBorradorPedido, type BorradorPedidoLocal,
} from "@/lib/borrador-pedido-local";

export type DatosBorradorLocal = Omit<BorradorPedidoLocal, "version" | "guardadoEn">;

/**
 * Copia local de las ediciones de un pedido en borrador. Lee una vez al montar
 * (`hallada`: lo que quedó de otra sesión), escribe con un debounce corto
 * mientras se edita y vuelca lo pendiente al desmontar o al ocultar la página,
 * para que cerrar el cajón no pierda nada. `borrar` cancela lo pendiente y
 * elimina la copia (guardado con éxito o «Descartar»).
 */
export function useBorradorLocal(orderId: string) {
  const [hallada, setHallada] = useState<BorradorPedidoLocal | null>(null);
  const pendiente = useRef<DatosBorradorLocal | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setHallada(leerBorradorPedido(almacenBorradorPedido(), orderId)); }, [orderId]);

  const escribirYa = useCallback(() => {
    if (temporizador.current) { clearTimeout(temporizador.current); temporizador.current = null; }
    if (pendiente.current) {
      guardarBorradorPedido(almacenBorradorPedido(), orderId, pendiente.current);
      pendiente.current = null;
    }
  }, [orderId]);

  const programar = useCallback((datos: DatosBorradorLocal) => {
    pendiente.current = datos;
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(escribirYa, RETRASO_ESCRITURA_BORRADOR_MS);
  }, [escribirYa]);

  const borrar = useCallback(() => {
    if (temporizador.current) { clearTimeout(temporizador.current); temporizador.current = null; }
    pendiente.current = null;
    borrarBorradorPedido(almacenBorradorPedido(), orderId);
  }, [orderId]);

  const olvidarHallada = useCallback(() => setHallada(null), []);

  useEffect(() => {
    window.addEventListener("pagehide", escribirYa);
    return () => { window.removeEventListener("pagehide", escribirYa); escribirYa(); };
  }, [escribirYa]);

  return { hallada, programar, borrar, olvidarHallada };
}
