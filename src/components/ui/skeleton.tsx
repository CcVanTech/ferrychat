"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Retraso antes de enseñar un esqueleto: evita el destello en respuestas rápidas. */
export const RETRASO_ESQUELETO_MS = 150;

/**
 * Bloque de esqueleto (decorativo). `animate-pulse` se apaga con
 * `prefers-reduced-motion`; el color sale de un token de tema.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("block animate-pulse rounded-md bg-secondary motion-reduce:animate-none", className)}
    />
  );
}

/**
 * Contenedor de un esqueleto: un solo `role="status"` con su texto para
 * lector de pantalla y, dentro, las piezas decorativas.
 */
export function SkeletonRegion({
  texto,
  className,
  children,
}: {
  texto: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">{texto}</span>
      <div aria-hidden className="contents">
        {children}
      </div>
    </div>
  );
}

/**
 * Número o texto que aún no llega: ocupa su hueco con un esqueleto (tras el
 * retraso de siempre) y el lector de pantalla oye «Cargando…», nunca un cero
 * falso. Un cero real, ya cargado, se pinta con el texto normal.
 */
export function SkeletonDato({ ancho = "w-16", className }: { ancho?: string; className?: string }) {
  const visible = useDiferido(true);
  return (
    <>
      <span className="sr-only">Cargando…</span>
      <span aria-hidden className={cn("inline-flex h-4 max-w-full items-center align-middle", className)}>
        {visible ? <Skeleton className={cn("h-3.5", ancho)} /> : null}
      </span>
    </>
  );
}

/**
 * `true` cuando `activo` lleva al menos `retraso` ms encendido. Al apagarse
 * vuelve a `false` al instante, así el siguiente periodo de carga también
 * espera su retraso.
 */
export function useDiferido(activo: boolean, retraso: number = RETRASO_ESQUELETO_MS): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!activo) {
      setVisible(false);
      return;
    }
    const t = setTimeout(() => setVisible(true), retraso);
    return () => clearTimeout(t);
  }, [activo, retraso]);
  return visible;
}
