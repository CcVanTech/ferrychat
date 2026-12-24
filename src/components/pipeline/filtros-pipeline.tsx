"use client";

import { ChipFiltro, alternarValor } from "@/components/ui/chip-filtro";
import { PRIORITY_LABELS, PRIORITY_VALUES } from "@/server/leads/priority";
import {
  FILTROS_VACIOS,
  ORIGEN_LABELS,
  ORIGEN_VALUES,
  hayFiltros,
  type FiltrosPipeline,
} from "@/lib/pipeline-filtros";

/**
 * Barra de filtros del tablero: prioridad y origen del cliente, con chips
 * activos y «Limpiar». Cada dimensión es multi-selección e incluye su «Sin X»
 * (sin prioridad / sin origen), que es el valor NULL del dato. Sin nada
 * elegido no se esconde a nadie.
 */
export function FiltrosPipeline({
  filtros,
  onCambio,
}: {
  filtros: FiltrosPipeline;
  onCambio: (f: FiltrosPipeline) => void;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <div
        role="group"
        aria-label="Filtrar por prioridad"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="mr-0.5 text-xs font-semibold text-text-2">Prioridad</span>
        {PRIORITY_VALUES.map((p) => (
          <ChipFiltro
            key={p}
            marcado={filtros.prioridades.includes(p)}
            onClick={() =>
              onCambio({
                ...filtros,
                prioridades: alternarValor(filtros.prioridades, p),
              })
            }
          >
            {PRIORITY_LABELS[p]}
          </ChipFiltro>
        ))}
        <ChipFiltro
          marcado={filtros.sinPrioridad}
          onClick={() => onCambio({ ...filtros, sinPrioridad: !filtros.sinPrioridad })}
        >
          Sin prioridad
        </ChipFiltro>
      </div>

      <div
        role="group"
        aria-label="Filtrar por origen"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="mr-0.5 text-xs font-semibold text-text-2">Origen</span>
        {ORIGEN_VALUES.map((o) => (
          <ChipFiltro
            key={o}
            marcado={filtros.origenes.includes(o)}
            onClick={() =>
              onCambio({ ...filtros, origenes: alternarValor(filtros.origenes, o) })
            }
          >
            {ORIGEN_LABELS[o]}
          </ChipFiltro>
        ))}
        <ChipFiltro
          marcado={filtros.sinOrigen}
          onClick={() => onCambio({ ...filtros, sinOrigen: !filtros.sinOrigen })}
        >
          Sin origen
        </ChipFiltro>
      </div>

      {hayFiltros(filtros) && (
        <button
          type="button"
          onClick={() => onCambio(FILTROS_VACIOS)}
          className="h-8 rounded-full px-2 text-[12.5px] font-semibold text-brand-ink underline underline-offset-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Limpiar filtros
        </button>
      )}
      <span className="sr-only">Filtros activos</span>
    </div>
  );
}
