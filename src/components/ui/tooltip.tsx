"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * Tooltip ligero: aparece al pasar el cursor o al enfocar con teclado
 * (`focus-visible`), tras un retraso corto. Va en un portal a `document.body`
 * con posición fija: las tablas tienen `overflow-auto` y lo recortarían.
 * Alineado al borde derecho del control, debajo de él. Se oculta con Escape,
 * scroll o cuando `oculto` es true (p. ej. con su menú abierto).
 */

const RETRASO_MS = 400;

export function Tooltip({
  texto,
  oculto = false,
  children,
}: {
  texto: string;
  oculto?: boolean;
  /** Recibe el id del tooltip para `aria-describedby` del control. */
  children: (describedBy: string) => ReactNode;
}) {
  const id = useId();
  const envoltorio = useRef<HTMLSpanElement>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [montado, setMontado] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number }>({ top: 0, right: 0 });

  useEffect(() => { setMontado(true); }, []);

  function ocultar() {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;
    setVisible(false);
  }

  function mostrar() {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      const r = envoltorio.current?.getBoundingClientRect();
      if (!r) return;
      setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
      setVisible(true);
    }, RETRASO_MS);
  }

  useEffect(() => {
    if (!visible) return;
    const alTeclear = (e: KeyboardEvent) => { if (e.key === "Escape") ocultar(); };
    window.addEventListener("scroll", ocultar, true);
    window.addEventListener("resize", ocultar);
    document.addEventListener("keydown", alTeclear);
    return () => {
      window.removeEventListener("scroll", ocultar, true);
      window.removeEventListener("resize", ocultar);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [visible]);

  useEffect(() => () => { if (temporizador.current) clearTimeout(temporizador.current); }, []);
  useEffect(() => { if (oculto) ocultar(); }, [oculto]);

  return (
    <span
      ref={envoltorio}
      className="inline-flex"
      onMouseEnter={mostrar}
      onMouseLeave={ocultar}
      onFocus={(e) => { if (e.target.matches(":focus-visible")) mostrar(); }}
      onBlur={ocultar}
      onPointerDown={ocultar}
    >
      {children(id)}
      {montado && createPortal(
        <span
          id={id}
          role="tooltip"
          style={{ top: pos.top, right: pos.right }}
          className={cn(
            "pointer-events-none fixed z-[90] whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-[12px] font-medium text-background shadow-pop transition-opacity duration-100 motion-reduce:transition-none",
            visible && !oculto ? "opacity-100" : "opacity-0"
          )}
        >
          {texto}
        </span>,
        document.body
      )}
    </span>
  );
}
