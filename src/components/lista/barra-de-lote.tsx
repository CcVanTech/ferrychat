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
 * Barra de lote estilo correo, única para los listados: casilla maestra, «N seleccionados», «Seleccionar todos»,
 * las acciones del listado (`children`) y «Cancelar». Con 0 seleccionados sigue ocupando su sitio pero se ve vacía
 * (`visibility`, no `display`), así que al aparecer NO empuja la lista; la animación respeta prefers-reduced-motion.
 * Solo el contador queda en el árbol de accesibilidad con 0 (región `aria-live`), para anunciar «0 seleccionados».
 *
 * Con ≥ 1 seleccionado es un `role="toolbar"`. Quien la use coloca la barra sobre el desplazamiento de su lista
 * (no dentro), de modo que nunca tapa contenido, y llama a `alEscape` desde el `onKeyDown` de la barra y de la lista.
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
  const activa = seleccionados > 0;
  const estado = estadoMaestra(seleccionados, visibles);
  const hayMas = estado !== "todas";
  const etiquetaTodos = textoSeleccionarTodos(visibles, hayFiltros);
  // Sin selección los controles no se ven ni se enfocan, pero conservan su espacio.
  const oculto = "transition-[opacity,visibility] duration-200 motion-reduce:transition-none";
  const apagado = !activa && "invisible opacity-0";
  return (
    <div role={activa ? "toolbar" : "group"} aria-label="Acciones de la selección" data-lote={activa ? "activa" : "vacia"}
      className={cn("barra-lote min-h-14 rounded-xl border p-1 transition-[background-color,border-color] duration-200 motion-reduce:transition-none",
        activa ? "border-border-strong bg-subtle" : "border-transparent", className)}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <CasillaMaestra estado={estado} etiqueta="Seleccionar o quitar todos los visibles" className={cn(oculto, apagado)}
          onChange={() => onMaestra(alPulsarMaestra(estado))} />
        {/* Texto único del recuento: la región en vivo del listado (anuncia también el paso a 0). */}
        <span role="status" aria-live="polite"
          className={cn("min-w-[8.5rem] whitespace-nowrap text-[15px] font-semibold text-foreground", oculto, !activa && "opacity-0")}>
          {textoSeleccionados(seleccionados)}
        </span>
        {/* Con todo marcado el enlace se oculta (conserva su sitio) y el foco pasa a la maestra. En móvil no se muestra:
            la maestra cubre parcial → todos y así la barra mide siempre lo mismo (fila 1: maestra, recuento y Cancelar; fila 2: acciones). */}
        <button type="button" aria-label={etiquetaTodos}
          onClick={(ev) => {
            const barra = ev.currentTarget.closest<HTMLElement>("[data-lote]");
            onSeleccionarTodos();
            barra?.querySelector<HTMLInputElement>("input[type=checkbox]")?.focus({ preventScroll: true });
          }}
          className={cn(CLASE_ENLACE, "text-brand-ink max-md:hidden", oculto, (!activa || !hayMas) && "invisible opacity-0")}>
          {etiquetaTodos}
        </button>
        <div className={cn("order-last flex basis-full items-center md:order-none md:ml-auto md:basis-auto", oculto, apagado)}>{children}</div>
        <button type="button" onClick={onCancelar} className={cn(CLASE_ENLACE, "ml-auto text-text-2 md:ml-0", oculto, apagado)}>
          Cancelar
        </button>
      </div>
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
