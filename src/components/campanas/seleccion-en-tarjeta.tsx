"use client";

/**
 * ÚNICO punto de adaptación local de «selección en la esquina derecha» (solo Campañas).
 *
 * SUSTITUIR cuando la rama de selección en esquina esté integrada:
 *   `CasillaEnEsquina` → `SeleccionEnEsquina` (`@/components/ui/casilla`)
 *   `alClicCuerpo`     → `alClicCuerpo`       (`@/components/lista/clic-cuerpo`)
 *   `useEscapeSinFoco` → `useEscapeSinFoco`   (`@/components/lista/use-escape-sin-foco`)
 * Aquí solo se reutilizan `SeleccionDeTarjeta` y los tokens que ya existen.
 */
import { useEffect, useRef, type MouseEvent, type RefObject } from "react";
import { SeleccionDeTarjeta } from "@/components/ui/casilla";
import { cn } from "@/lib/utils";

/** La esquina superior derecha: la comparten la casilla y el menú «⋮», sin mover el contenido. */
export const CLASE_ESQUINA = "absolute right-0.5 top-0.5";

/**
 * `visible` = hay selección en la lista. En reposo la casilla sigue en el DOM y en el orden de Tab,
 * pero no se ve ni captura el puntero; con foco de teclado aparece. Lleva `peer` para que «⋮» se aparte.
 */
export function CasillaEnEsquina({ checked, onChange, etiqueta, visible }: {
  checked: boolean; onChange: () => void; etiqueta: string; visible: boolean;
}) {
  return (
    <SeleccionDeTarjeta
      checked={checked}
      onChange={onChange}
      etiqueta={etiqueta}
      className={cn(CLASE_ESQUINA, "peer z-[2]", !visible && "pointer-events-none opacity-0 has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100")}
    />
  );
}

const SELECTOR_CONTROL = "a, button, input, label, select, textarea, [role=button], [role=menu], [role=menuitem], [role=dialog]";

/** Clic en el cuerpo = alternar; no sobre un control propio, un menú en portal o un arrastre para copiar. */
export function alClicCuerpo(ev: MouseEvent<HTMLElement>, alternar: () => void) {
  const origen = ev.target instanceof Element ? ev.target : null;
  if (!origen || !ev.currentTarget.contains(origen)) return;
  const control = origen.closest(SELECTOR_CONTROL);
  if (control && ev.currentTarget.contains(control)) return;
  if (window.getSelection()?.toString()) return;
  alternar();
}

/** Donde Escape ya tiene otro dueño: campos de texto, desplegables y menús. La casilla no. */
const SELECTOR_ESCAPE_AJENO = "input:not([type=checkbox]), select, textarea, [role=menu]";

/** Escape sale de la selección desde la zona o un contenedor suyo; nunca con un diálogo abierto. */
export function useEscapeSinFoco(activo: boolean, salir: () => void, raiz: RefObject<HTMLElement | null>) {
  const alSalir = useRef(salir);
  alSalir.current = salir;
  useEffect(() => {
    if (!activo) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !(e.target instanceof Element)) return;
      const zona = raiz.current;
      // Una pestaña oculta sigue montada: su selección no debe consumir la tecla.
      if (!zona || zona.closest("[hidden]") || document.querySelector('[aria-modal="true"]')) return;
      // Tocar una tarjeta deja el foco en un contenedor de la zona (`body` o `<main tabindex=-1>`): también vale.
      if (!e.target.contains(zona) && (!zona.contains(e.target) || e.target.closest(SELECTOR_ESCAPE_AJENO))) return;
      e.preventDefault();
      alSalir.current();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [activo, raiz]);
}
