"use client";

import { useEffect, useRef } from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Casilla de selección ÚNICA del flujo de pedidos, inventario y catálogo: cuadrada con esquinas
 * redondeadas, borde de 1.5 px, y marcada = fondo primario con ✓. 18 px en filas y 22 px en
 * tarjetas (sin sombra). `clasesCasilla` es la fuente de verdad del aspecto; la usan el botón
 * `CasillaCatalogo` (catálogo y cajón) y `CasillaSeleccion` (tablas y tarjetas de las listas).
 */
export function clasesCasilla(marcada: boolean, enTarjeta = false): string {
  return cn(
    "grid shrink-0 place-items-center border-[1.5px]",
    // Radio en px, nunca `rounded-md`: en este proyecto `md` = var(--radius) = 14 px y en una caja de
    // 22 px el radio se acota al 50 %, o sea un círculo.
    enTarjeta ? "h-[22px] w-[22px] rounded-[6px]" : "h-[18px] w-[18px] rounded-[5px]",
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
export function CasillaSeleccion({ checked, indeterminada = false, onChange, etiqueta, enTarjeta, deshabilitada, className, nombre, valor }: {
  checked: boolean; indeterminada?: boolean; onChange: () => void; etiqueta: string;
  enTarjeta?: boolean; deshabilitada?: boolean; className?: string;
  /** Solo para las que viajan en un formulario nativo. */
  nombre?: string; valor?: string;
}) {
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { if (campo.current) campo.current.indeterminate = indeterminada; }, [indeterminada]);
  const marcada = checked || indeterminada;
  return (
    <span className={cn("relative inline-grid place-items-center", className)}>
      <input ref={campo} type="checkbox" name={nombre} value={valor} aria-label={etiqueta} checked={checked} disabled={deshabilitada} onChange={onChange}
        className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
      <span aria-hidden className={cn(clasesCasilla(marcada, enTarjeta),
        "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background peer-disabled:opacity-50")}>
        {indeterminada ? <Minus className="h-3 w-3" strokeWidth={3.2} /> : checked ? <Check className="h-3 w-3" strokeWidth={3.2} /> : null}
      </span>
    </span>
  );
}

/**
 * Selección en TARJETAS: un área de al menos 44×44 px en pantalla (`--area-seleccion`, globals.css) con la casilla de 22 px
 * al centro. Las filas y tablas no la usan.
 */
export const CLASE_AREA_SELECCION = "relative grid h-[var(--area-seleccion)] w-[var(--area-seleccion)] shrink-0 cursor-pointer place-items-center";

/** La esquina superior derecha de una tarjeta: la comparten la casilla y el menú «⋮». */
export const CLASE_ESQUINA = "absolute right-0.5 top-0.5";

/**
 * Casilla de esquina en reposo (sin selección): sigue en el DOM con su nombre y en el orden de Tab, pero no se ve ni
 * captura el puntero; con foco de teclado aparece.
 */
const CLASE_LABEL_EN_REPOSO = "pointer-events-none opacity-0 has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100";

/** El área de selección de tarjeta con un checkbox real; quien la usa solo la coloca. */
export function SeleccionDeTarjeta({ checked, onChange, etiqueta, className }: {
  checked: boolean; onChange: () => void; etiqueta: string; className?: string;
}) {
  return (
    <label className={cn(CLASE_AREA_SELECCION, className)}>
      <CasillaSeleccion enTarjeta checked={checked} etiqueta={etiqueta} onChange={onChange} />
    </label>
  );
}

/**
 * Casilla en la esquina superior derecha de una tarjeta. `visible` = hay selección en la lista (o la tarjeta está
 * marcada). Lleva `peer` para que el «⋮» que comparte la esquina se aparte cuando la casilla recibe el foco.
 */
export function SeleccionEnEsquina({ checked, onChange, etiqueta, visible, className }: {
  checked: boolean; onChange: () => void; etiqueta: string; visible: boolean; className?: string;
}) {
  return (
    <label className={cn(CLASE_AREA_SELECCION, CLASE_ESQUINA, "peer z-[2]", !visible && CLASE_LABEL_EN_REPOSO, className)}>
      <CasillaSeleccion enTarjeta checked={checked} etiqueta={etiqueta} onChange={onChange} />
    </label>
  );
}
