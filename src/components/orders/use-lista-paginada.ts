"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CoordinadorDeLista,
  normalizarNavegacion,
  type DatosPaginados,
  type NavegacionPaginada,
} from "@/lib/lista-paginada";

export type { RespuestaPaginada } from "@/lib/lista-paginada";

/**
 * 102 — Página numerada de un listado (Pedidos / Envíos) servida por el
 * servidor. Guarda solo la página vigente; al cambiar filtros, búsqueda, orden
 * o tamaño vuelve a la página 1 y descarta respuestas viejas. La referencia
 * estable de la primera página viaja a las siguientes (y al retroceder) para
 * no mezclar consultas ni incorporar altas posteriores al recorrido; solo se
 * renueva al reiniciar o cuando el servidor la rechaza.
 */
export function useListaPaginada<T>({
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
  // Ajuste de estado al cambiar de consulta: si se vuelve a una clave anterior
  // después de navegar otra, no se resucita su página vieja.
  if (nav.clave !== clave) setNav(normalizarNavegacion(nav, clave));
  const navVigente = normalizarNavegacion(nav, clave);
  const pedida = navVigente.pagina;
  const navRef = useRef(navVigente);
  navRef.current = navVigente;
  const [datos, setDatos] = useState<DatosPaginados<T> | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const coordinadorRef = useRef<CoordinadorDeLista<T> | null>(null);
  if (!coordinadorRef.current) {
    coordinadorRef.current = new CoordinadorDeLista<T>((destino) => fetch(destino));
  }
  const coordinador = coordinadorRef.current;
  const avisoRef = useRef(onReferenciaVencida);
  avisoRef.current = onReferenciaVencida;

  useEffect(() => {
    const inicio = coordinador.preparar({ clave, consulta, limite, url, pagina: pedida, version });
    if (inicio.tipo === "reusar") {
      // Ya se mostraba esa página: se cancela lo que estuviera en vuelo y se
      // limpia cualquier indicador de la solicitud anterior.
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
      const respuesta = resultado.respuesta;
      setCargando(false);
      setError(false);
      setDatos({ ...respuesta, clave });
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

  /** Vuelve a la página 1 con una referencia nueva (p. ej. tras crear un pedido). */
  const reiniciar = useCallback(() => {
    coordinador.invalidar();
    coordinador.limpiarReferencia();
    navRef.current = { clave, pagina: 1 };
    setNav({ clave, pagina: 1 });
    setVersion((v) => v + 1);
  }, [clave, coordinador]);

  // `datos` puede ser de la consulta o página ANTERIOR mientras llega la nueva:
  // se conserva atenuado (`obsoleto`) en vez de vaciar la lista y volver a «0 de 0».
  // `desfasado` lo detecta ya en el primer render tras cambiar filtro o página,
  // antes de que el efecto marque `cargando`.
  const desfasado = datos !== null && (datos.clave !== clave || datos.pagina !== pedida);
  const obsoleto = datos !== null && !error && (cargando || desfasado);
  return { datos, cargando, error, obsoleto, irA, recargar, reiniciar };
}
