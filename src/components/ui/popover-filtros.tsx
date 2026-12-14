"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "./tooltip";

/**
 * Botón «Filtros · N» que abre un popover (`role="dialog"`, no modal). Se
 * cierra con Esc (devolviendo el foco al botón) o tocando fuera. `activos`
 * es el número de filtros distintos del valor por defecto.
 *
 * El popover se ancla al ANCESTRO POSICIONADO más cercano (el contenedor del
 * panel, que debe llevar `relative`), no al botón: ocupa el ancho del
 * contenedor con tope de 20 rem y alineado a su izquierda, así nunca se sale
 * por la izquierda en un panel estrecho.
 */
export function PopoverFiltros({
  activos, etiqueta = "Filtros", children, pie, className, tintado = false,
}: {
  /** Botón con tinte de marca también sin filtros activos (como en la maqueta del panel). */
  tintado?: boolean;
  activos: number;
  etiqueta?: string;
  children: ReactNode;
  /** Pie del popover: «N de M pedidos · Quitar filtros». */
  pie?: ReactNode;
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const idPanel = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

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

  return (
    <div ref={raiz} className={className}>
      <Tooltip texto={activos ? `${etiqueta}, ${activos} activos` : etiqueta} oculto={abierto}>
        {(d) => (
          <button
            ref={boton}
            type="button"
            aria-expanded={abierto}
            aria-haspopup="dialog"
            aria-controls={abierto ? idPanel : undefined}
            aria-label={activos ? `${etiqueta}, ${activos} activos` : etiqueta}
            aria-describedby={d}
            onClick={() => setAbierto((v) => !v)}
            className={cn(
              "relative inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activos ? "border-primary bg-brand-tint text-brand-ink"
              : tintado ? "border-brand-soft bg-brand-tint text-brand-ink hover:bg-brand-soft"
              : "border-input bg-background text-foreground hover:bg-accent"
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            <span>{activos ? `${etiqueta} · ${activos}` : etiqueta}</span>
          </button>
        )}
      </Tooltip>
      {abierto && (
        <div
          id={idPanel}
          role="dialog"
          aria-label={etiqueta}
          className="absolute inset-x-2 top-full z-30 mt-1 max-w-80 space-y-4 rounded-2xl border bg-popover p-4 shadow-lg"
        >
          {children}
          {pie && <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs text-text-2">{pie}</div>}
        </div>
      )}
    </div>
  );
}
