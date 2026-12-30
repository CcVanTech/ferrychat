"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  TONOS_ETAPA,
  nombreDeTono,
  type TonoEtapa,
} from "@/lib/pipeline-colores";

/** Punto de muestra por tono: solo tokens de tema, nunca hex. */
export const PUNTO_TONO: Record<TonoEtapa, string> = {
  neutral: "bg-text-3",
  brand: "bg-brand",
  warning: "bg-warning",
  success: "bg-success",
  danger: "bg-danger",
};

/**
 * 138 — Selector de color de una etapa: botón circular con el color actual que
 * abre un menú de cinco muestras con su nombre. Teclado (flechas, Inicio/Fin,
 * Escape devuelve el foco al botón), clic fuera cierra y en móvil respeta el
 * área táctil de 44 px.
 */
export function SelectorColorEtapa({
  tono,
  deshabilitado = false,
  onElegir,
}: {
  tono: TonoEtapa;
  deshabilitado?: boolean;
  onElegir: (tono: TonoEtapa) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const idMenu = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const opciones = useRef<Array<HTMLButtonElement | null>>([]);
  const nombre = nombreDeTono(tono);

  useEffect(() => {
    if (!abierto) return;
    const indice = TONOS_ETAPA.findIndex((t) => t.id === tono);
    opciones.current[Math.max(0, indice)]?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAbierto(false);
        boton.current?.focus();
      }
    };
    const alTocar = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", alTocar);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", alTocar);
    };
  }, [abierto, tono]);

  function elegir(valor: TonoEtapa) {
    setAbierto(false);
    boton.current?.focus();
    onElegir(valor);
  }

  function teclasMenu(e: React.KeyboardEvent<HTMLDivElement>) {
    const actuales = opciones.current.filter((x): x is HTMLButtonElement =>
      Boolean(x)
    );
    if (actuales.length === 0) return;
    const i = actuales.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      actuales[(i + 1 + actuales.length) % actuales.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      actuales[(i - 1 + actuales.length) % actuales.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      actuales[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      actuales[actuales.length - 1]?.focus();
    }
  }

  return (
    <div ref={raiz} className="relative shrink-0">
      <button
        ref={boton}
        type="button"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? idMenu : undefined}
        aria-label={`Color de la etapa: ${nombre}`}
        disabled={deshabilitado}
        onClick={() => setAbierto((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !abierto) {
            e.preventDefault();
            setAbierto(true);
          }
        }}
        className={cn(
          "grid h-7 w-7 place-items-center rounded-full border border-border-strong bg-background transition-[box-shadow] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 max-sm:h-11 max-sm:w-11",
          abierto && "ring-2 ring-ring"
        )}
      >
        <span
          aria-hidden
          className={cn("h-4 w-4 rounded-full border border-border", PUNTO_TONO[tono])}
        />
      </button>
      {abierto && (
        <div
          id={idMenu}
          role="menu"
          aria-label="Elegir color de la etapa"
          onKeyDown={teclasMenu}
          className="absolute right-0 top-full z-50 mt-1 w-44 rounded-xl border bg-popover p-1 shadow-pop"
        >
          {TONOS_ETAPA.map((t, i) => {
            const activa = t.id === tono;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  opciones.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={activa}
                onClick={() => elegir(t.id)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none max-sm:min-h-11",
                  activa && "bg-brand-tint text-brand-ink"
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "h-4 w-4 shrink-0 rounded-full border border-border-strong",
                    PUNTO_TONO[t.id]
                  )}
                />
                <span className="flex-1 truncate">{t.nombre}</span>
                {activa && (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
