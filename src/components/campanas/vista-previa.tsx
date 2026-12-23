"use client";

import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Resultado } from "@/lib/campanas/tipos";
import { EstadoDestinatario } from "./estado-destinatario";

/** Burbuja tipo WhatsApp con el texto exacto que quedaría en el historial. */
export function VistaPrevia({ resultados, elegidoId, onElegir }: {
  resultados: readonly Resultado[];
  elegidoId: string;
  onElegir: (id: string) => void;
}) {
  const elegido = resultados.find((r) => r.contactoId === elegidoId) ?? resultados[0];

  return (
    <section aria-labelledby="titulo-vista-previa" className="rounded-xl border bg-subtle p-3">
      <h3 id="titulo-vista-previa" className="mb-2 font-semibold">Vista previa · Simulación</h3>
      {!elegido ? (
        <p className="text-[13px] text-text-3">Elige destinatarios para ver su mensaje.</p>
      ) : (
        <>
          <Label htmlFor="destinatario-previa">Destinatario</Label>
          <Select id="destinatario-previa" className="mt-1 [&_select]:h-11" value={elegido.contactoId} onChange={(e) => onElegir(e.target.value)}>
            {resultados.map((r) => <option key={r.contactoId} value={r.contactoId}>{r.nombre}</option>)}
          </Select>
          <div className="mt-2"><EstadoDestinatario resultado={elegido} /></div>
          <div className="thread-bg mt-2 flex min-h-40 flex-col justify-end rounded-lg p-3">
            {elegido.texto === null ? (
              <p className="self-center rounded-lg border bg-card px-3 py-2 text-center text-[13px] text-text-2">No recibiría ningún mensaje.</p>
            ) : (
              <p data-testid="burbuja-previa" className="burbuja-out max-w-[88%] self-end whitespace-pre-wrap break-words rounded-2xl rounded-br-sm border border-bubble-out-border bg-bubble-out px-3 py-2 text-sm leading-relaxed shadow-sm">
                {elegido.texto}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
