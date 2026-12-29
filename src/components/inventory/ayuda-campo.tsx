"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Ayuda acotada de formulario: icono Info de 15 px con objetivo táctil de
 * 44×44, tooltip en portal por encima de diálogos y cajones (z-[100]).
 * Abre con hover, foco de teclado o tap; cierra al pulsar fuera o con Escape.
 * El Escape se intercepta en captura para cerrar primero la ayuda y no el
 * diálogo que la contiene.
 */
export function AyudaCampo({
  texto,
  etiqueta = "Más información",
  className,
  campoId,
}: {
  texto: string;
  etiqueta?: string;
  className?: string;
  /** Id del campo asociado (input/select): evita solapar el label o el valor al posicionarse. */
  campoId?: string;
}) {
  const id = useId();
  const botonRef = useRef<HTMLButtonElement>(null);
  const globoRef = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 8, width: 280, arriba: false, maxHeight: 240 });

  useLayoutEffect(() => {
    if (!abierto) return;
    const reposicionar = () => {
      const boton = botonRef.current?.getBoundingClientRect();
      if (!boton) return;
      const campo = campoId ? document.querySelector<HTMLElement>(`[data-campo="${campoId}"]`) : null;
      const contenedor = campo?.getBoundingClientRect() ?? boton;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(296, vw - 16);
      const izquierda = Math.min(Math.max(8, contenedor.left + contenedor.width / 2 - width / 2), vw - width - 8);
      const alto = globoRef.current?.offsetHeight ?? 0;
      const arribaCabe = contenedor.top - 16;
      const abajoCabe = vh - contenedor.bottom - 16;
      let top: number;
      let maxHeight = vh - 16;
      if (campo && alto <= arribaCabe) {
        // Preferido: encima del label/etiqueta del campo asociado.
        top = contenedor.top - 8 - alto;
      } else if (alto <= abajoCabe) {
        // Si encima no cabe (o es una ayuda de título), debajo del campo/botón.
        top = contenedor.bottom + 8;
      } else if (arribaCabe >= abajoCabe) {
        maxHeight = Math.max(80, arribaCabe);
        top = Math.max(8, contenedor.top - 8 - Math.min(alto, maxHeight));
      } else {
        maxHeight = Math.max(80, abajoCabe);
        top = contenedor.bottom + 8;
      }
      setPos({ top, left: izquierda, width, arriba: top < contenedor.top, maxHeight });
    };
    reposicionar();
    const raf = requestAnimationFrame(reposicionar);
    window.addEventListener("scroll", reposicionar, true);
    window.addEventListener("resize", reposicionar);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", reposicionar, true);
      window.removeEventListener("resize", reposicionar);
    };
  }, [abierto, texto, campoId]);

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setAbierto(false);
    };
    const alPulsar = (e: PointerEvent) => {
      const objetivo = e.target as Node | null;
      if (!objetivo) return;
      if (botonRef.current?.contains(objetivo) || globoRef.current?.contains(objetivo)) return;
      setAbierto(false);
    };
    document.addEventListener("keydown", alTeclear, true);
    document.addEventListener("pointerdown", alPulsar, true);
    return () => {
      document.removeEventListener("keydown", alTeclear, true);
      document.removeEventListener("pointerdown", alPulsar, true);
    };
  }, [abierto]);

  return (
    <span className={cn("relative inline-flex shrink-0 items-center", className)}>
      <button
        ref={botonRef}
        type="button"
        aria-label={etiqueta}
        aria-describedby={id}
        aria-expanded={abierto}
        aria-controls={id}
        onClick={(e) => {
          e.stopPropagation();
          setAbierto(true);
        }}
        onMouseEnter={() => setAbierto(true)}
        onMouseLeave={() => setAbierto(false)}
        onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setAbierto(true); }}
        onBlur={() => setAbierto(false)}
        className="-my-3 inline-grid h-11 w-11 shrink-0 place-items-center rounded-full text-text-3 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
      >
        <Info className="h-[15px] w-[15px]" strokeWidth={2} aria-hidden />
      </button>
      {abierto && typeof document !== "undefined" && createPortal(
        <div
          ref={globoRef}
          id={id}
          role="tooltip"
          data-ayuda-campo="true"
          style={{
            position: "fixed",
            top: pos.top,
            left: pos.left,
            width: pos.width,
            maxHeight: pos.maxHeight,
            zIndex: 100,
          }}
          className="overflow-y-auto rounded-md border border-border bg-popover px-3 py-2 text-xs leading-relaxed text-popover-foreground shadow-pop"
        >
          {texto}
        </div>,
        document.body
      )}
    </span>
  );
}
