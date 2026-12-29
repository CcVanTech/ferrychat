"use client";

import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { cn } from "@/lib/utils";
import {
  alPulsarMaestra, estadoMaestra, textoSeleccionados, textoSeleccionarTodos, type EstadoMaestra,
} from "@/lib/seleccion-listado";

/**
 * Casilla maestra con área táctil de 44 px (la usan la barra de lote y el encabezado de una tabla).
 * Parcial = `indeterminate` nativo, que el navegador expone como `mixed`.
 */
export function CasillaMaestra({ estado, etiqueta, onChange, className }: {
  estado: EstadoMaestra; etiqueta: string; onChange: () => void; className?: string;
}) {
  return (
    <label className={cn("grid h-11 w-11 shrink-0 cursor-pointer place-items-center", className)}>
      <CasillaSeleccion checked={estado === "todas"} indeterminada={estado === "parcial"} etiqueta={etiqueta} onChange={onChange} />
    </label>
  );
}

const CLASE_ENLACE = "inline-flex min-h-11 items-center rounded-md px-1.5 text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Anuncio persistente del recuento (región `aria-live="polite"` siempre montada: una región que aparece con su texto ya
 * puesto no se anuncia de forma fiable). El texto lleva el prefijo «Selección:» para no repetir el del recuento visible.
 */
export function AnuncioDeSeleccion({ seleccionados }: { seleccionados: number }) {
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {seleccionados > 0 ? `Selección: ${textoSeleccionados(seleccionados)}` : "Sin selección"}
    </p>
  );
}

/**
 * Barra de lote estilo correo, única para los listados, pensada como CONTENIDO DE UNA RANURA: el listado se la da a su
 * barra de herramientas (`reemplazo` de `BarraListado`) mientras haya ≥ 1 seleccionado, y la barra ocupa el mismo sitio y
 * el mismo alto que la de herramientas (con 0 no hay barra de lote ni hueco reservado; nada se desplaza).
 * Lleva: casilla maestra, «N seleccionados», «Seleccionar todos» (no en móvil), las acciones del listado (`children`) y
 * «Cancelar». Es un `role="toolbar"`; la maqueta (una fila ancha o dos estrechas, y el sitio que deja al conmutador de
 * vista) está en `.barra-lote` de globals.css. Sin transiciones: aparece y desaparece al instante.
 * Quien la use llama a `alEscape` desde el `onKeyDown` de la barra y de la lista, y anuncia el recuento con `AnuncioDeSeleccion`.
 */
export function BarraDeLote({ seleccionados, visibles, hayFiltros = false, onMaestra, onSeleccionarTodos, onCancelar, children, className }: {
  seleccionados: number;
  /** Filas que hoy muestra el listado (el alcance de «Seleccionar todos»). */
  visibles: number;
  hayFiltros?: boolean;
  onMaestra: (accion: ReturnType<typeof alPulsarMaestra>) => void;
  onSeleccionarTodos: () => void;
  onCancelar: () => void;
  /** Acciones del listado (Imprimir, Más acciones…): un solo hijo con su propio contenedor. */
  children?: ReactNode;
  className?: string;
}) {
  const estado = estadoMaestra(seleccionados, visibles);
  const hayMas = estado !== "todas";
  const etiquetaTodos = textoSeleccionarTodos(visibles, hayFiltros);
  return (
    <div role="toolbar" aria-label="Acciones de la selección" data-lote="activa" className={cn("barra-lote", className)}>
      <CasillaMaestra estado={estado} etiqueta="Seleccionar o quitar todos los visibles"
        onChange={() => onMaestra(alPulsarMaestra(estado))} />
      <span className="whitespace-nowrap text-[15px] font-semibold text-foreground">{textoSeleccionados(seleccionados)}</span>
      {/* Con todo marcado el enlace se oculta y el foco pasa a la maestra. En móvil no se muestra: la maestra cubre
          parcial → todos (fila 1: maestra, recuento y Cancelar; fila 2: acciones). */}
      <button type="button" aria-label={etiquetaTodos}
        onClick={(ev) => {
          const barra = ev.currentTarget.closest<HTMLElement>("[data-lote]");
          onSeleccionarTodos();
          barra?.querySelector<HTMLInputElement>("input[type=checkbox]")?.focus({ preventScroll: true });
        }}
        className={cn(CLASE_ENLACE, "text-brand-ink max-md:hidden", !hayMas && "hidden")}>
        {etiquetaTodos}
      </button>
      <div className="bll-acciones">{children}</div>
      <button type="button" onClick={onCancelar} className={cn(CLASE_ENLACE, "bll-cancelar text-text-2")}>
        Cancelar
      </button>
    </div>
  );
}

/** Escape cancela la selección (si hay) cuando el foco está en la lista o en la barra. Devuelve si lo atendió. */
export function alEscape(ev: ReactKeyboardEvent<HTMLElement>, seleccionados: number, cancelar: () => void): boolean {
  if (ev.key !== "Escape" || ev.defaultPrevented || seleccionados === 0) return false;
  ev.preventDefault();
  cancelar();
  return true;
}
