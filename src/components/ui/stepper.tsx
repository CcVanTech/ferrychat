"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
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

/** Botón circular sin borde dentro de la píldora: el hover pinta un círculo, no un rectángulo. 32 px visibles, 44 de área táctil. */
const BOTON_REDONDO =
  "relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-transparent transition-colors before:absolute before:-inset-1.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent";

/**
 * 082 — Un campo de texto siempre cumple `:focus-visible`, también al hacer clic: el anillo
 * azul aparecía al tocarlo con el ratón. Se muestra solo si lo último que hizo la persona fue
 * teclear (Tab, flechas…); con ratón o toque basta el cursor y el número seleccionado.
 */
let ultimaEntrada: "teclado" | "puntero" = "teclado";
let escuchando = false;
function vigilarEntrada() {
  if (escuchando || typeof document === "undefined") return;
  escuchando = true;
  document.addEventListener("pointerdown", () => { ultimaEntrada = "puntero"; }, true);
  document.addEventListener("keydown", () => { ultimaEntrada = "teclado"; }, true);
}

// Desde que carga el módulo, para no perder el clic que abre el editor antes de que exista el campo.
vigilarEntrada();

const BOTON_COMPACTO =
  "relative mx-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[50%] bg-transparent text-foreground transition-colors before:absolute before:-inset-2 before:content-[''] hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent";

/**
 * «− N +» con tope. Los botones miden 36 px visibles con área táctil de 48 (44 con el zoom 0.93).
 * El número es un campo editable: se confirma al salir o con Enter y siempre
 * se acota a [min, max]. Lo escrito inválido vuelve al valor anterior.
 */
export function Stepper({
  valor, onCambio, min = 0, max, etiqueta, etiquetaMenos, etiquetaMas, mostrarMax = true, deshabilitado, className, compacto = false, llenar = false,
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
  /**
   * 082 — Píldora unificada de 32 px (botones de 44 px de área táctil) para los renglones del
   * cajón de pedido. Suma el teclado de la maqueta: el campo se selecciona al enfocar, solo admite
   * dígitos (4 como máximo), ↑/↓ suben y bajan, Esc restaura y suelta el foco.
   */
  compacto?: boolean;
  /**
   * Solo con `compacto`. Por defecto la píldora tiene su ancho natural (campo fijo de 56 px). Con `llenar`
   * ocupa todo el ancho de su contenedor y el campo crece entre «−» y «+». Es explícito: no depende de
   * que algún ancestro lleve la clase `w-full`.
   */
  llenar?: boolean;
}) {
  const idPista = useId();
  const campo = useRef<HTMLInputElement>(null);
  /** Esc descarta lo escrito: el blur que le sigue no debe confirmarlo (y el cajón, que escucha Esc en `document`, no debe cerrarse). */
  const descartar = useRef(false);
  const [anillo, setAnillo] = useState(false);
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

  if (compacto) {
    /** Un botón que se deshabilita en el tope suelta el foco: pasa al campo. */
    const aplicar = (n: number) => {
      const final = acotar(n, min, max);
      if (final === valor) return;
      onCambio(final);
      if (final <= min || (max !== undefined && final >= max)) requestAnimationFrame(() => campo.current?.focus());
    };
    return (
      <div className={cn("inline-flex items-center", llenar ? "w-full" : "shrink-0", className)}>
        <div
          role="group"
          aria-label={`Cantidad: ${etiqueta}`}
          data-anillo={anillo}
          className={cn("inline-flex h-9 items-center rounded-[18px] border border-input bg-background data-[anillo=true]:border-ring data-[anillo=true]:ring-2 data-[anillo=true]:ring-ring", llenar && "w-full")}
        >
          <Tooltip texto={etiquetaMenos ?? `Quitar uno: ${etiqueta}`} alinear="inicio">
            {(d) => (
              <button
                type="button"
                className={BOTON_COMPACTO}
                aria-label={etiquetaMenos ?? `Quitar uno: ${etiqueta}`}
                aria-describedby={d}
                disabled={deshabilitado || enPiso}
                onClick={() => aplicar(valor - 1)}
              >
                <Minus className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </Tooltip>
          <input
            ref={campo}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label={etiqueta}
            value={borrador}
            disabled={deshabilitado}
            maxLength={4}
            onFocus={(e) => { setAnillo(ultimaEntrada === "teclado"); e.currentTarget.select(); }}
            onChange={(e) => setBorrador(e.target.value.replace(/\D/g, "").slice(0, 4))}
            onBlur={() => { setAnillo(false); if (descartar.current) descartar.current = false; else confirmar(); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); confirmar(); }
              else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); descartar.current = true; setBorrador(String(valor)); e.currentTarget.blur(); }
              else if (e.key === "ArrowUp") { e.preventDefault(); aplicar(valor + 1); }
              else if (e.key === "ArrowDown") { e.preventDefault(); aplicar(valor - 1); }
            }}
            className={cn("h-[34px] min-w-0 rounded-none border-0 bg-transparent p-0 text-center text-[15px] font-bold tabular-nums text-foreground selection:bg-brand-soft outline-none focus-visible:outline-none disabled:opacity-50",
              llenar ? "w-auto flex-1" : "w-14 flex-none")}
          />
          <Tooltip texto={etiquetaMas ?? `Agregar uno: ${etiqueta}`} alinear="inicio">
            {(d) => (
              <button
                type="button"
                className={BOTON_COMPACTO}
                aria-label={etiquetaMas ?? `Agregar uno: ${etiqueta}`}
                aria-describedby={d}
                disabled={deshabilitado || enTope}
                onClick={() => aplicar(valor + 1)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </Tooltip>
        </div>
      </div>
    );
  }

  /** Con mínimo 0, el «−» de la cantidad 1 quita el artículo del pedido: se dibuja como papelera. */
  const quita = min === 0 && valor === 1;
  const textoMenos = etiquetaMenos ?? (quita ? `Quitar del pedido: ${etiqueta}` : `Quitar uno: ${etiqueta}`);

  return (
    <div className={cn("inline-flex flex-col items-start gap-1", className)}>
      <div className="inline-flex h-9 w-full items-center justify-between rounded-full border border-primary bg-transparent px-0.5">
        <Tooltip texto={textoMenos} alinear="inicio">
          {(d) => (
            <button
              type="button"
              className={cn(BOTON_REDONDO, quita ? "text-danger-text hover:bg-danger-soft" : "text-brand-ink hover:bg-brand-soft")}
              aria-label={textoMenos}
              aria-describedby={d}
              disabled={deshabilitado || enPiso}
              onClick={() => onCambio(acotar(valor - 1, min, max))}
            >
              {quita ? <Trash2 className="h-4 w-4" aria-hidden /> : <Minus className="h-4 w-4" aria-hidden />}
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
          className="h-8 w-12 min-w-0 rounded-full border-0 bg-transparent p-0 text-center text-sm font-bold tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        />
        <Tooltip texto={etiquetaMas ?? `Agregar uno: ${etiqueta}`} alinear="inicio">
          {(d) => (
            <button
              type="button"
              className={cn(BOTON_REDONDO, "text-brand-ink hover:bg-brand-soft")}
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
