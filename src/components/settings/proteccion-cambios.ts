"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Quien va a salir del panel pregunta aquí; null = no hay nada que perder. */
export type Guardia = React.MutableRefObject<((accion: () => void) => void) | null>;

export type Proteccion = ReturnType<typeof useProteccionCambios>;

/**
 * 123 — Con cambios sin guardar, cerrar, cambiar de persona o pestaña y seguir
 * un enlace preguntan primero; recargar usa el aviso del navegador. Atrás y
 * Adelante no se interceptan: el App Router no permite cancelarlos sin tocar
 * el historial.
 */
export function useProteccionCambios(sucio: boolean, guardia: Guardia) {
  const [pendiente, setPendiente] = useState<(() => void) | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!sucio) return;
    guardia.current = (accion) => setPendiente(() => accion);
    const antesDeSalir = (e: BeforeUnloadEvent) => e.preventDefault();
    const enlace = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a[href]");
      if (!a || a.getAttribute("target") === "_blank" || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      const href = a.getAttribute("href")!;
      setPendiente(() => () => router.push(href));
    };
    window.addEventListener("beforeunload", antesDeSalir);
    document.addEventListener("click", enlace, true);
    return () => {
      guardia.current = null;
      window.removeEventListener("beforeunload", antesDeSalir);
      document.removeEventListener("click", enlace, true);
    };
  }, [sucio, guardia, router]);

  const seguir = () => setPendiente(null);
  return {
    pendiente: pendiente !== null,
    seguir,
    olvidar: seguir,
    descartar(limpiar: () => void) {
      const salir = pendiente;
      guardia.current = null;
      limpiar();
      setPendiente(null);
      salir?.();
    },
    /** Para el cierre del cajón (X o Escape). */
    cerrar(onCerrar: () => void) {
      if (pendiente) seguir();
      else if (guardia.current) guardia.current(onCerrar);
      else onCerrar();
    },
  };
}
