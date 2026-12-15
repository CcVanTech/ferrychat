"use client";

import { useEffect, useId, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "./tooltip";

/** Acota `n` a [min, max] y lo redondea a entero. `max` ausente = sin tope. */
export function acotar(n: number, min: number, max?: number): number {
  const entero = Math.round(n);
  const arriba = max === undefined ? entero : Math.min(entero, max);
  return Math.max(min, arriba);
}

/** Lo escrito → número, o `null` si no es un entero válido (vacío, «abc», «1.5»). */
export function leerEntero(texto: string): number | null {
  const t = texto.trim();
  if (!/^-?\d+$/.test(t)) return null;
  return Number(t);
}

const BOTON =
  "relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-input bg-background text-foreground before:absolute before:-inset-1.5 before:content-[''] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

/**
 * «− N +» con tope. Los botones miden 36 px visibles con área táctil de 48 (44 con el zoom 0.93).
 * El número es un campo editable: se confirma al salir o con Enter y siempre
 * se acota a [min, max]. Lo escrito inválido vuelve al valor anterior.
 */
export function Stepper({
  valor, onCambio, min = 0, max, etiqueta, etiquetaMenos, etiquetaMas, mostrarMax = true, deshabilitado, className,
}: {
  valor: number;
  onCambio: (n: number) => void;
  min?: number;
  max?: number;
  /** Nombre accesible del campo numérico (p. ej. «Cantidad de Cemento»). */
  etiqueta: string;
  etiquetaMenos?: string;
  etiquetaMas?: string;
  /** Muestra la pista «Máx. N» cuando hay `max` y se alcanzó. */
  mostrarMax?: boolean;
  deshabilitado?: boolean;
  className?: string;
}) {
  const idPista = useId();
  const [borrador, setBorrador] = useState(String(valor));
  useEffect(() => setBorrador(String(valor)), [valor]);

  const enTope = max !== undefined && valor >= max;
  const enPiso = valor <= min;
  const pista = mostrarMax && max !== undefined && enTope;

  function confirmar() {
    const n = leerEntero(borrador);
    if (n === null) { setBorrador(String(valor)); return; }
    const final = acotar(n, min, max);
    setBorrador(String(final));
    if (final !== valor) onCambio(final);
  }

  return (
    <div className={cn("inline-flex flex-col items-start gap-1", className)}>
      <div className="inline-flex items-center gap-2">
        <Tooltip texto={etiquetaMenos ?? `Quitar uno: ${etiqueta}`} alinear="inicio">
          {(d) => (
            <button
              type="button"
              className={BOTON}
              aria-label={etiquetaMenos ?? `Quitar uno: ${etiqueta}`}
              aria-describedby={d}
              disabled={deshabilitado || enPiso}
              onClick={() => onCambio(acotar(valor - 1, min, max))}
            >
              <Minus className="h-4 w-4" aria-hidden />
            </button>
          )}
        </Tooltip>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={etiqueta}
          aria-describedby={pista ? idPista : undefined}
          value={borrador}
          disabled={deshabilitado}
          onChange={(e) => setBorrador(e.target.value)}
          onBlur={confirmar}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); confirmar(); } }}
          className="h-11 w-[52px] rounded-full border border-input bg-background text-center text-sm font-semibold tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        />
        <Tooltip texto={etiquetaMas ?? `Agregar uno: ${etiqueta}`} alinear="inicio">
          {(d) => (
            <button
              type="button"
              className={BOTON}
              aria-label={etiquetaMas ?? `Agregar uno: ${etiqueta}`}
              aria-describedby={d}
              disabled={deshabilitado || enTope}
              onClick={() => onCambio(acotar(valor + 1, min, max))}
            >
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          )}
        </Tooltip>
      </div>
      {pista && <span id={idPista} className="px-1 text-xs text-muted-foreground">Máx. {max}</span>}
    </div>
  );
}
