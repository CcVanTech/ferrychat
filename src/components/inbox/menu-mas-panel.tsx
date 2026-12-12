"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { EllipsisVertical } from "lucide-react";
import { cn } from "@/lib/utils";

export type AccionMenuPanel = {
  clave: string;
  etiqueta: string;
  icono: ReactNode;
  onSelect: () => void;
  /** Tono destructivo; va después de un separador. */
  destructiva?: boolean;
};

/**
 * Menú ⋮ de la cabecera del panel del contacto (visible en ambas pestañas).
 * Esc o tocar fuera lo cierra y devuelve el foco al botón; ↑/↓ mueven el foco.
 * El menú flota por encima del scroll del panel (z-50; la cabecera, z-30).
 */
export function MenuMasPanel({ acciones }: { acciones: AccionMenuPanel[] }) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const idMenu = useId();

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); setAbierto(false); boton.current?.focus(); }
    };
    const alTocar = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", alTocar);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", alTocar);
    };
  }, [abierto]);

  if (acciones.length === 0) return null;

  function moverFoco(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const i = items.indexOf(document.activeElement as HTMLElement);
    const sig = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[sig]?.focus();
  }

  return (
    <div ref={raiz} className="relative">
      <button
        ref={boton}
        type="button"
        aria-label="Más acciones"
        title="Más acciones"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? idMenu : undefined}
        onClick={() => setAbierto((v) => !v)}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-text-2 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent"
      >
        <EllipsisVertical className="h-4 w-4" aria-hidden />
      </button>
      {abierto && (
        <div
          id={idMenu}
          role="menu"
          aria-label="Más acciones"
          onKeyDown={moverFoco}
          className="absolute right-0 top-full z-50 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border bg-popover p-1 shadow-lg"
        >
          {acciones.map((a, i) => (
            <div key={a.clave}>
              {a.destructiva && i > 0 && <div role="separator" className="my-1 h-px bg-border" />}
              <button
                type="button"
                role="menuitem"
                autoFocus={i === 0}
                onClick={() => { setAbierto(false); a.onSelect(); }}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  a.destructiva ? "text-danger-text hover:bg-danger-tint" : "hover:bg-accent"
                )}
              >
                <span aria-hidden className="shrink-0">{a.icono}</span>
                {a.etiqueta}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
