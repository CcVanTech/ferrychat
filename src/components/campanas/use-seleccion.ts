"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useEscapeSinFoco } from "@/components/lista/use-escape-sin-foco";
import { alternarValor } from "@/components/ui/chip-filtro";

/**
 * Selección transitoria de contactos, igual en la campaña y en la audiencia.
 * Al salir, el foco va a `ancla` (la zona de filtros), que no desaparece.
 */
export function useSeleccion<Zona extends HTMLElement>() {
  const [marcados, setMarcados] = useState<string[]>([]);
  const zona = useRef<Zona>(null);
  const ancla = useRef<HTMLDivElement>(null);
  const enSeleccion = marcados.length > 0;

  function salir() {
    setMarcados([]);
    ancla.current?.focus({ preventScroll: true });
  }
  useEscapeSinFoco(enSeleccion, salir, zona);

  /** Escape dentro de la zona: respeta campos, menús y diálogos; la casilla y el cuerpo sí salen. */
  function alEscape(ev: ReactKeyboardEvent<HTMLElement>) {
    if (!enSeleccion || ev.key !== "Escape" || ev.defaultPrevented) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    const origen = ev.target instanceof Element ? ev.target : null;
    if (origen?.closest('input:not([type="checkbox"]), select, textarea, [role="menu"]')) return;
    ev.preventDefault();
    ev.stopPropagation();
    salir();
  }

  const alternar = (id: string) => setMarcados((m) => alternarValor(m, id));

  return { marcados, setMarcados, alternar, salir, alEscape, zona, ancla };
}
