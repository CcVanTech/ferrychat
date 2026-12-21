"use client";

import { useEffect, useRef } from "react";
import {
  NAV_ESCRITORIO_COOKIE,
  NAV_ESCRITORIO_COOKIE_MAX_AGE,
  type NavegacionEscritorio,
} from "@/lib/nav-escritorio";

/** Avisa al cascarón ya pintado sin esperar a que el servidor recargue. */
const EVENTO_NAVEGACION = "ferrychat:navegacion-escritorio";

/** Guarda la elección de esta persona (cookie local) y la aplica al momento. */
export function guardarNavegacionEscritorio(valor: NavegacionEscritorio): void {
  try {
    document.cookie = `${NAV_ESCRITORIO_COOKIE}=${valor};path=/;max-age=${NAV_ESCRITORIO_COOKIE_MAX_AGE};samesite=lax`;
  } catch {
    // Sin cookies vale la de esta pestaña hasta recargar; nada se rompe.
  }
  window.dispatchEvent(
    new CustomEvent<NavegacionEscritorio>(EVENTO_NAVEGACION, { detail: valor })
  );
}

export function useCambiosDeNavegacionEscritorio(
  alCambiar: (valor: NavegacionEscritorio) => void
): void {
  const ref = useRef(alCambiar);
  ref.current = alCambiar;
  useEffect(() => {
    const oir = (e: Event) => ref.current((e as CustomEvent<NavegacionEscritorio>).detail);
    window.addEventListener(EVENTO_NAVEGACION, oir);
    return () => window.removeEventListener(EVENTO_NAVEGACION, oir);
  }, []);
}
