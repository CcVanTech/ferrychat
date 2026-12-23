"use client";

import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";
import { desmarcarVisibles, marcarVisibles } from "@/lib/campanas/marcas";

/** Barra de marcas. Siempre visible (deshabilitada en reposo) para que nada se mueva al marcar. */
export function BarraMarcas({ barra, marcados, visibles, onMarcados, onCancelar, children }: {
  barra: RefObject<HTMLDivElement | null>;
  marcados: readonly string[];
  visibles: readonly string[];
  onMarcados: (ids: string[]) => void;
  onCancelar: () => void;
  /** Acciones que aplican las marcas (incluir, quitar…). */
  children: ReactNode;
}) {
  const ocultos = marcados.filter((id) => !visibles.includes(id)).length;
  return (
    <div ref={barra} tabIndex={-1} role="group" aria-label="Selección de contactos" className="mt-3 rounded-xl border border-border-strong p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <p role="status" className="min-h-10 px-1 text-[13px] font-semibold">
        Marcados: {marcados.length}{ocultos > 0 && ` (${ocultos} ocultos por los filtros)`}
        <span className="block text-xs font-normal text-text-3">Marcar no cambia nada hasta que elijas una acción.</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="h-11" disabled={!visibles.length} onClick={() => onMarcados(marcarVisibles(marcados, visibles))}>
          Marcar filtrados ({visibles.length})
        </Button>
        <Button type="button" variant="ghost" className="h-11" disabled={ocultos === marcados.length} onClick={() => onMarcados(desmarcarVisibles(marcados, visibles))}>
          Desmarcar filtrados
        </Button>
        {children}
        <Button type="button" variant="ghost" className="h-11" disabled={!marcados.length} onClick={onCancelar}>Cancelar selección</Button>
      </div>
    </div>
  );
}
