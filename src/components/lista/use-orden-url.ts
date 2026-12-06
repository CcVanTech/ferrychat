"use client";

import { useCallback, useEffect, useState } from "react";
import {
  escribirOrden,
  leerOrden,
  siguienteOrden,
  type EstadoOrden,
} from "@/lib/orden-listado";

/**
 * 080 — Estado de orden de un listado, guardado en la URL (`?orden=&dir=`).
 * Se lee tras montar (el servidor pinta el orden por defecto: sin desajuste de
 * hidratación) y se escribe con `replaceState`, sin ensuciar el historial ni
 * tocar el hash del detalle. Un `orden` que no es columna ordenable se ignora.
 */
export function useOrdenUrl(idsOrdenables: readonly string[]) {
  const [orden, setOrden] = useState<EstadoOrden | null>(null);
  const clave = idsOrdenables.join("|");

  useEffect(() => {
    const leer = () =>
      setOrden(leerOrden(window.location.search, clave ? clave.split("|") : []));
    leer();
    window.addEventListener("popstate", leer);
    return () => window.removeEventListener("popstate", leer);
  }, [clave]);

  const alternar = useCallback((id: string) => {
    setOrden((actual) => {
      const siguiente = siguienteOrden(actual, id);
      const url = new URL(window.location.href);
      url.search = escribirOrden(url.search, siguiente);
      window.history.replaceState(null, "", url);
      return siguiente;
    });
  }, []);

  return { orden, alternar };
}
