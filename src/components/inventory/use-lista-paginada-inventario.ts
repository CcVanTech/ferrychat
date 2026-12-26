"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CoordinadorDeLista,
  normalizarNavegacion,
  type DatosPaginados,
  type NavegacionPaginada,
  type RespuestaPaginada,
} from "@/lib/lista-paginada";

/**
 * 108 — Página numerada de un listado de Inventario o Movimientos (la API usa
 * `items` en vez de `orders`). Reutiliza el mismo coordinador de 102: una
 * respuesta de una generación anterior se descarta, volver a una página ya
 * servida la reutiliza y la referencia estable viaja al navegar y al
 * retroceder hasta que se reinicia o el servidor la rechaza.
 */

export type PaginaDeLista<T> = DatosPaginados<T> & { items: T[] };

export function useListaPaginadaInventario<T>({
  url,
  consulta,
  limite,
  onReferenciaVencida,
}: {
  url: string;
  /** Query sin `pagina`, `limit` ni `ref` (orden estable de claves). */
  consulta: string;
  limite: number;
  onReferenciaVencida?: () => void;
}) {
  const clave = `${url}|${consulta}|${limite}`;
  const [nav, setNav] = useState<NavegacionPaginada>({ clave, pagina: 1 });
  if (nav.clave !== clave) setNav(normalizarNavegacion(nav, clave));
  const navVigente = normalizarNavegacion(nav, clave);
  const pedida = navVigente.pagina;
  const navRef = useRef(navVigente);
  navRef.current = navVigente;
  const [datos, setDatos] = useState<PaginaDeLista<T> | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const coordinadorRef = useRef<CoordinadorDeLista<T> | null>(null);
  if (!coordinadorRef.current) {
    coordinadorRef.current = new CoordinadorDeLista<T>((destino) => fetch(destino), "items");
  }
  const coordinador = coordinadorRef.current;
  const avisoRef = useRef(onReferenciaVencida);
  avisoRef.current = onReferenciaVencida;

  useEffect(() => {
    const inicio = coordinador.preparar({ clave, consulta, limite, url, pagina: pedida, version });
    if (inicio.tipo === "reusar") {
      setCargando(false);
      setError(false);
      return () => { coordinador.invalidar(); };
    }
    setCargando(true);
    setError(false);
    void inicio.promesa.then((resultado) => {
      if (resultado.tipo === "descartada") return;
      if (resultado.tipo === "error") {
        setCargando(false);
        setError(true);
        return;
      }
      if (resultado.tipo === "referencia") {
        coordinador.limpiarReferencia();
        avisoRef.current?.();
        setCargando(false);
        setError(false);
        navRef.current = { clave, pagina: 1 };
        setNav({ clave, pagina: 1 });
        setVersion((v) => v + 1);
        return;
      }
      const respuesta: RespuestaPaginada<T> = resultado.respuesta;
      setCargando(false);
      setError(false);
      setDatos({ ...respuesta, items: respuesta.orders, clave });
      if (respuesta.pagina !== pedida) {
        navRef.current = { clave, pagina: respuesta.pagina };
        setNav({ clave, pagina: respuesta.pagina });
      }
    });
    return () => { coordinador.invalidar(); };
  }, [clave, pedida, version, url, limite, consulta, coordinador]);

  const irA = useCallback((pagina: number) => {
    if (navRef.current.clave === clave && navRef.current.pagina === pagina) return;
    coordinador.invalidar();
    navRef.current = { clave, pagina };
    setNav({ clave, pagina });
  }, [clave, coordinador]);

  const recargar = useCallback(() => {
    coordinador.invalidar();
    setVersion((v) => v + 1);
  }, [coordinador]);

  /** Vuelve a la página 1 con una referencia nueva (altas, ediciones o borrados). */
  const reiniciar = useCallback(() => {
    coordinador.invalidar();
    coordinador.limpiarReferencia();
    navRef.current = { clave, pagina: 1 };
    setNav({ clave, pagina: 1 });
    setVersion((v) => v + 1);
  }, [clave, coordinador]);

  // Mientras llega la consulta o página nueva se conserva lo anterior atenuado
  // (`obsoleto`), para no vaciar la lista ni pasar por «0 de 0». `desfasado`
  // se detecta en el primer render tras cambiar filtro o página.
  const desfasado = datos !== null && (datos.clave !== clave || datos.pagina !== pedida);
  const obsoleto = datos !== null && !error && (cargando || desfasado);
  return { datos, cargando, error, obsoleto, irA, recargar, reiniciar };
}
