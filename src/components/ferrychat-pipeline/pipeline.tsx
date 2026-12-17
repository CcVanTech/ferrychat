"use client";

import { useEffect, useState } from "react";
import { PipelineClient } from "@/components/pipeline/pipeline-client";
import { cn } from "@/lib/utils";
import { Promociones } from "./promociones";
import { Resultados } from "./resultados";

const PESTANAS = [["pipeline", "Pipeline"], ["promociones", "Promociones"], ["resultados", "Resultados"]] as const;

/** Pipeline como la maqueta: tablero, promociones y resultados. */
export function Pipeline({ currency, puedeAdministrar, verResultados = true }: { currency: string; puedeAdministrar: boolean; verResultados?: boolean }) {
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number][0]>("pipeline");
  // «Más › Resultados» llega con #resultados.
  useEffect(() => { if (verResultados && window.location.hash === "#resultados") setPestana("resultados"); }, [verResultados]);
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div role="tablist" aria-label="Secciones de Pipeline" className="flex shrink-0 border-b">
        {PESTANAS.filter(([id]) => verResultados || id !== "resultados").map(([id, etiqueta]) => (
          <button
            key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => setPestana(id)}
            className={cn(
              "h-12 flex-1 border-b-[3px] text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              pestana === id ? "border-brand text-brand-ink" : "border-transparent text-text-2 hover:text-foreground"
            )}
          >
            {etiqueta}
          </button>
        ))}
      </div>
      <div role="tabpanel" className={cn("min-h-0 flex-1", pestana === "pipeline" ? "overflow-hidden" : "overflow-auto p-4")}>
        {pestana === "pipeline" && <PipelineClient puedeEtapas={puedeAdministrar} />}
        {pestana === "promociones" && <Promociones currency={currency} puedeAdministrar={puedeAdministrar} />}
        {pestana === "resultados" && <Resultados />}
      </div>
    </div>
  );
}
