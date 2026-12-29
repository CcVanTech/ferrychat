"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import {
  ORDENES_PIPELINE,
  opcionDeOrden,
  type OrdenPipeline,
} from "@/lib/pipeline-tablero";

/**
 * 120 — Menú «Ordenar: …» del tablero. Cada opción dice qué ordena y cómo,
 * con una línea corta; el botón enseña el orden vigente. Se maneja con
 * teclado (flechas, Inicio/Fin, Escape) y cierra al tocar fuera.
 */
export function MenuOrden({
  orden,
  onCambio,
}: {
  orden: OrdenPipeline;
  onCambio: (orden: OrdenPipeline) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const idMenu = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const opciones = useRef<Array<HTMLButtonElement | null>>([]);
  const etiqueta = opcionDeOrden(orden).etiqueta;

  useEffect(() => {
    if (!abierto) return;
    const indice = ORDENES_PIPELINE.findIndex((o) => o.valor === orden);
    opciones.current[Math.max(0, indice)]?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAbierto(false);
        boton.current?.focus();
      }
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
  }, [abierto, orden]);

  function elegir(valor: OrdenPipeline) {
    onCambio(valor);
    setAbierto(false);
    boton.current?.focus();
  }

  function teclasMenu(e: React.KeyboardEvent<HTMLDivElement>) {
    const actuales = opciones.current.filter((x): x is HTMLButtonElement => Boolean(x));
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
    <div ref={raiz} className="relative">
      <Tooltip texto="Elegir el orden de todas las columnas" oculto={abierto}>
        {(descrito) => (
          <button
            ref={boton}
            type="button"
            aria-haspopup="menu"
            aria-expanded={abierto}
            aria-controls={abierto ? idMenu : undefined}
            aria-label={`Ordenar: ${etiqueta}`}
            aria-describedby={descrito}
            onClick={() => setAbierto((v) => !v)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && !abierto) {
                e.preventDefault();
                setAbierto(true);
              }
            }}
            className={cn(
              "inline-flex h-9 max-sm:h-11 max-w-full items-center gap-1.5 rounded-full border border-input bg-background px-3 text-[13px] font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              abierto && "border-primary bg-brand-tint text-brand-ink"
            )}
          >
            <span className="truncate">Ordenar: {etiqueta}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </button>
        )}
      </Tooltip>
      {abierto && (
        <div
          id={idMenu}
          role="menu"
          aria-label="Ordenar tratos"
          onKeyDown={teclasMenu}
          className="absolute left-0 top-full z-40 mt-1 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border bg-popover p-1.5 shadow-lg"
        >
          {ORDENES_PIPELINE.map((o, i) => {
            const activa = o.valor === orden;
            return (
              <button
                key={o.valor}
                ref={(el) => {
                  opciones.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={activa}
                onClick={() => elegir(o.valor)}
                className={cn(
                  "flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                  activa && "bg-brand-tint"
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border",
                    activa ? "border-primary bg-primary text-background" : "border-border-strong"
                  )}
                >
                  {activa && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-foreground">
                    {o.etiqueta}
                  </span>
                  <span className="block text-[11.5px] leading-snug text-text-3">
                    {o.explicacion}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
