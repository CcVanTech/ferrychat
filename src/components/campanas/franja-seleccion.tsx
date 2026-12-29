"use client";

import type { ReactNode } from "react";
import { AnuncioDeSeleccion, BarraDeLote } from "@/components/lista/barra-de-lote";
import { marcarVisibles } from "@/lib/campanas/marcas";
import { cn } from "@/lib/utils";

/**
 * La barra de lote de los listados, superpuesta a los filtros: aparece solo con
 * selección y ocupa su mismo hueco, así que nada se mueve.
 */
export function FranjaSeleccion({ marcados, visibles, hayFiltros, onMarcados, onCancelar, acciones, children }: {
  marcados: readonly string[];
  visibles: readonly string[];
  hayFiltros: boolean;
  onMarcados: (ids: string[]) => void;
  onCancelar: () => void;
  acciones: ReactNode;
  /** Lo que hay en reposo (filtros o recuento). */
  children: ReactNode;
}) {
  const hay = marcados.length > 0;
  const ocultos = marcados.filter((id) => !visibles.includes(id)).length;
  return (
    <div className="barra-pedidos grid grid-cols-[minmax(0,1fr)] items-center [&>*]:min-w-0">
      <div className={cn("[grid-area:1/1]", hay && "invisible")}>{children}</div>
      {/* Desde `sm` las acciones van en la misma fila: la barra no mide más que los filtros y nada se desplaza. */}
      <div className={cn("[grid-area:1/1] sm:[&_.bll-acciones]:!order-none sm:[&_.bll-acciones]:!basis-auto", !hay && "invisible")}>
        <BarraDeLote
          seleccionados={marcados.length}
          visibles={visibles.length}
          hayFiltros={hayFiltros}
          onMaestra={(accion) => (accion === "quitar" ? onCancelar() : onMarcados(marcarVisibles(marcados, visibles)))}
          onSeleccionarTodos={() => onMarcados(marcarVisibles(marcados, visibles))}
          onCancelar={onCancelar}
        >
          <div className="flex flex-wrap items-center gap-2">
            {acciones}
            {ocultos > 0 && <span className="text-xs text-text-3">{ocultos} ocultos por los filtros</span>}
          </div>
        </BarraDeLote>
      </div>
      <AnuncioDeSeleccion seleccionados={marcados.length} />
    </div>
  );
}
