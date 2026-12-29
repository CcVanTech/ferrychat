"use client";

import { ChevronDown, History, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { resumen } from "@/lib/campanas/motor";
import type { Simulacion } from "@/lib/campanas/tipos";
import { formatearFechaYHora } from "@/lib/fechas";
import { cn } from "@/lib/utils";
import { EstadoDestinatario } from "./estado-destinatario";

/** Historial local de simulaciones: conserva el texto exacto que se previsualizó. */
export function Historial({ historial: todas, filtro, onQuitarFiltro, abierta, onAbrir }: {
  historial: Simulacion[];
  /** «Ver simulaciones» de una campaña. */
  filtro: string | null;
  onQuitarFiltro: () => void;
  abierta: string | null;
  onAbrir: (id: string | null) => void;
}) {
  const historial = filtro ? todas.filter((s) => s.campanaId === filtro) : todas;
  const cabecera = filtro && (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-text-2">
      <span>Simulaciones de una sola campaña.</span>
      <Button variant="outline" className="h-11" onClick={onQuitarFiltro}>
        <X className="h-4 w-4" aria-hidden /> Quitar filtro
      </Button>
    </div>
  );
  if (historial.length === 0) {
    return (
      <>
        {cabecera}
        <EmptyState icon={History} title="Sin simulaciones todavía" description="Cuando simules una campaña, aquí verás quién la habría recibido y quién no." />
      </>
    );
  }
  const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <>
      {cabecera}
      <ul aria-label="Historial de simulaciones" className="flex flex-col gap-[var(--hueco)]">
        {historial.map((s) => {
          const cuentas = resumen(s.resultados);
          const estaAbierta = abierta === s.id;
          return (
            <li key={s.id} className="rounded-2xl border border-border-strong">
              <button
                type="button"
                aria-expanded={estaAbierta}
                aria-controls={`detalle-${s.id}`}
                onClick={() => onAbrir(estaAbierta ? null : s.id)}
                className="flex min-h-11 w-full items-center gap-3 rounded-2xl p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{s.nombreCampana}</span>
                  <span className="block text-[13px] text-text-3">
                    Simulación · {formatearFechaYHora(s.fecha, { zona })} · {cuentas.textoLibre + cuentas.plantilla} de {cuentas.total} la habrían recibido
                  </span>
                </span>
                <ChevronDown className={cn("h-4 w-4 shrink-0", estaAbierta && "rotate-180")} aria-hidden />
              </button>
              <ul id={`detalle-${s.id}`} hidden={!estaAbierta} className="border-t px-4 pb-2">
                {s.resultados.map((r) => (
                  <li key={r.contactoId} className="border-b py-3 last:border-b-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{r.nombre}</span>
                      <EstadoDestinatario resultado={r} />
                    </div>
                    {r.texto !== null && <p data-testid="texto-historial" className="mt-1 whitespace-pre-wrap break-words text-[13px] text-text-2">{r.texto}</p>}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </>
  );
}
