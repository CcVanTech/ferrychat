"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * Menú flotante anclado a un botón, con portal a `document.body`: la tabla tiene
 * `overflow-auto` y un menú absoluto se recortaría. Cierra con Escape, clic
 * fuera, scroll o cambio de tamaño; solo hay uno abierto a la vez. Las flechas
 * mueven el foco entre las opciones.
 */

export const ITEM_MENU =
  "flex min-h-9 w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-[13px] font-medium hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 md:min-h-8";

const EVENTO_ABIERTO = "ferrychat:menu-flotante-abierto";
const MARGEN = 8;

export function MenuFlotante({
  ancla,
  etiqueta,
  ancho = 208,
  onCerrar,
  children,
}: {
  ancla: HTMLElement | null;
  etiqueta: string;
  ancho?: number;
  onCerrar: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const cerrarRef = useRef(onCerrar);
  cerrarRef.current = onCerrar;
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  // Posición: alineado al borde derecho del botón; si no cabe abajo, se abre hacia arriba.
  useLayoutEffect(() => {
    if (!ancla || !panel.current) return;
    const r = ancla.getBoundingClientRect();
    const alto = panel.current.offsetHeight;
    const left = Math.max(MARGEN, Math.min(r.right - ancho, window.innerWidth - ancho - MARGEN));
    const abajo = r.bottom + 4;
    const top = abajo + alto > window.innerHeight - MARGEN ? Math.max(MARGEN, r.top - alto - 4) : abajo;
    setPos((p) => (p && p.top === top && p.left === left ? p : { top, left }));
  }, [ancla, ancho, children]);

  useEffect(() => {
    const cerrar = () => cerrarRef.current();
    const fuera = (e: PointerEvent) => {
      if (!(e.target instanceof Node)) return;
      if (panel.current?.contains(e.target) || ancla?.contains(e.target)) return;
      cerrar();
    };
    const scroll = (e: Event) => {
      if (e.target instanceof Node && panel.current?.contains(e.target)) return;
      cerrar();
    };
    const otro = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) cerrar();
    };
    window.dispatchEvent(new CustomEvent(EVENTO_ABIERTO, { detail: id }));
    window.addEventListener(EVENTO_ABIERTO, otro);
    document.addEventListener("pointerdown", fuera);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", cerrar);
    return () => {
      window.removeEventListener(EVENTO_ABIERTO, otro);
      document.removeEventListener("pointerdown", fuera);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", cerrar);
    };
  }, [ancla, id]);

  // Foco a la primera opción una sola vez, cuando el panel ya es visible: con
  // `visibility: hidden` el navegador ignora el foco y Escape no llegaría aquí.
  // No se repite si cambia la posición (p. ej. al desplegar «Columnas»).
  const enfocado = useRef(false);
  useEffect(() => {
    if (!pos || enfocado.current) return;
    enfocado.current = true;
    panel.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')?.focus();
  }, [pos]);

  function alTeclear(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      // Solo cierra el menú: el cajón o el diálogo de abajo siguen abiertos.
      e.stopPropagation();
      e.preventDefault();
      onCerrar();
      ancla?.focus();
      return;
    }
    if (e.key === "Tab") { onCerrar(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    const opciones = Array.from(
      panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled]):not([aria-disabled="true"])') ?? []
    );
    if (opciones.length === 0) return;
    e.preventDefault();
    const actual = opciones.indexOf(document.activeElement as HTMLElement);
    const destino =
      e.key === "Home" ? 0
        : e.key === "End" ? opciones.length - 1
          : e.key === "ArrowDown" ? (actual + 1) % opciones.length
            : (actual - 1 + opciones.length) % opciones.length;
    opciones[destino]?.focus();
  }

  return createPortal(
    <div
      ref={panel}
      role="menu"
      aria-label={etiqueta}
      onKeyDown={alTeclear}
      style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, width: ancho, visibility: pos ? "visible" : "hidden" }}
      className={cn("fixed z-[80] rounded-md border bg-popover p-1 text-popover-foreground shadow-pop")}
    >
      {children}
    </div>,
    document.body
  );
}

export function SeparadorMenu() {
  return <div role="separator" className="my-1 h-px bg-border" />;
}
