"use client";

import { useEffect, useRef } from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Casilla de selección ÚNICA del flujo de pedidos, inventario y catálogo: cuadrada con esquinas
 * redondeadas, borde de 1.5 px, y marcada = fondo primario con ✓. 18 px en filas y 22 px con
 * sombra suave en tarjetas. `clasesCasilla` es la fuente de verdad del aspecto; la usan el botón
 * `CasillaCatalogo` (catálogo y cajón) y `CasillaSeleccion` (tablas y tarjetas de las listas).
 */
export function clasesCasilla(marcada: boolean, enTarjeta = false): string {
  return cn(
    "grid shrink-0 place-items-center border-[1.5px]",
    // Radio en px, nunca `rounded-md`: en este proyecto `md` = var(--radius) = 14 px y en una caja de
    // 22 px el radio se acota al 50 %, o sea un círculo.
    enTarjeta ? "h-[22px] w-[22px] rounded-[6px] shadow-sm" : "h-[18px] w-[18px] rounded-[5px]",
    marcada
      ? "border-primary bg-primary text-primary-foreground"
      : cn("border-border-strong bg-background text-transparent", !enTarjeta && "hover:bg-accent"),
  );
}

/**
 * `<input type="checkbox">` real (rol, teclado y formularios intactos) dibujado con la casilla
 * estándar. `indeterminada` (casilla maestra) muestra «−». Se coloca dentro de un `<label>` que
 * da el área táctil.
 */
export function CasillaSeleccion({ checked, indeterminada = false, onChange, etiqueta, enTarjeta, deshabilitada, className }: {
  checked: boolean; indeterminada?: boolean; onChange: () => void; etiqueta: string;
  enTarjeta?: boolean; deshabilitada?: boolean; className?: string;
}) {
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { if (campo.current) campo.current.indeterminate = indeterminada; }, [indeterminada]);
  const marcada = checked || indeterminada;
  return (
    <span className={cn("relative inline-grid place-items-center", className)}>
      <input ref={campo} type="checkbox" aria-label={etiqueta} checked={checked} disabled={deshabilitada} onChange={onChange}
        className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
      <span aria-hidden className={cn(clasesCasilla(marcada, enTarjeta),
        "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background peer-disabled:opacity-50")}>
        {indeterminada ? <Minus className="h-3 w-3" strokeWidth={3.2} /> : checked ? <Check className="h-3 w-3" strokeWidth={3.2} /> : null}
      </span>
    </span>
  );
}
