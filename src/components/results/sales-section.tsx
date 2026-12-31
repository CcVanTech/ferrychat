"use client";

import { useState } from "react";
import type { Comparable, SalesBlockDto } from "@/lib/analytics";
import { formatearFecha } from "@/lib/fechas";
import { cn } from "@/lib/utils";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { useZonaNegocio } from "@/components/zona-negocio";
import { MenuGrafica, OpcionGrafica } from "./menu-grafica";
import { tarjetaResultados } from "./pedidos-section";
import { comparacionEnPalabras, formatearDias, importeResultados, mayorCaida, textoMuestra } from "./resultados";
import { SerieChart } from "./serie";
import { VentasSkeleton } from "./skeleton";

export function SalesSection({ data, anterior, comparar, onComparar, loading, error, currency, conPedidos }: {
  data: SalesBlockDto | null; anterior: SalesBlockDto | null; comparar: boolean; onComparar: (v: boolean) => void;
  loading: boolean; error: string | null; currency: string; conPedidos: boolean;
}) {
  const zona = useZonaNegocio();
  const [ver, setVer] = useState<"tasas" | "cifras">("tasas");
  if (!data) return error
    ? <section className={tarjetaResultados}><h3 className="text-base font-bold">Pipeline</h3><p role="status" className="py-3 text-sm text-danger-text">{error}</p></section>
    : <VentasSkeleton conPedidos={conPedidos} />;

  const { funnel, kpis, pipeline, cohortWinRate } = data;
  const max = Math.max(1, ...funnel.map((p) => p.reached));
  const ganadosCohorte = funnel.find((p) => p.kind === "won")?.reached ?? 0;
  const caida = mayorCaida(funnel);
  const dinero = (v: number) => importeResultados(v, currency);

  return <section className={cn(tarjetaResultados, "transition-opacity", loading && "opacity-60")} aria-busy={loading} aria-labelledby="pipeline-resultados">
    <div className="flex flex-wrap justify-between gap-3">
      <div>
        <h3 id="pipeline-resultados" className="text-base font-bold tracking-tight">Pipeline</h3>
        <p className="text-xs text-text-3">Hasta dónde llegaron los {cohortWinRate.sample} prospectos del periodo</p>
      </div>
      <div className="order-last w-full sm:order-none sm:ml-auto sm:w-auto sm:text-right">
        <strong className="text-2xl tabular-nums">{ver === "cifras" ? ganadosCohorte : cohortWinRate.value === null ? "—" : `${cohortWinRate.value} %`}</strong>
        <p className="text-xs text-text-3">{ver === "cifras" ? `Ganados de ${cohortWinRate.sample} prospectos del periodo`
          : `Tasa de cierre de la cohorte: ${ganadosCohorte} ${textoMuestra(cohortWinRate, "prospectos", "prospecto")}`}</p>
      </div>
      <MenuGrafica grafica="Pipeline">
        <OpcionGrafica titulo="Mostrar" valor={ver} onCambio={setVer}
          opciones={[{ valor: "tasas", etiqueta: "Tasas" }, { valor: "cifras", etiqueta: "Cifras" }]} />
      </MenuGrafica>
    </div>

    {cohortWinRate.sample > 0 ? (
      <ol className="mt-4 grid gap-3 lg:grid-flow-col lg:auto-cols-fr lg:grid-rows-[auto_5.5rem_auto] lg:gap-0">
        {funnel.map((paso, i) => {
          const ancho = 100 * paso.reached / max;
          const siguiente = funnel[i + 1];
          const borde = 100 * (siguiente?.reached ?? paso.reached) / max;
          const pasa = paso.advanceRate;
          const color = { opacity: 0.3 + 0.7 * i / Math.max(1, funnel.length - 1) };
          return <li key={paso.stageId ?? paso.kind} className="min-w-0 lg:row-span-3 lg:grid lg:grid-rows-subgrid lg:pr-0.5">
            <p className="self-end break-words text-xs font-semibold"><strong className="mr-1.5 text-xl tabular-nums">{paso.reached}</strong>{paso.name}</p>
            <div className="my-1.5 hidden h-20 bg-brand-ink lg:block" aria-hidden style={{
              ...color,
              clipPath: `polygon(0 ${50 - ancho / 2}%,100% ${50 - borde / 2}%,100% ${50 + borde / 2}%,0 ${50 + ancho / 2}%)`,
            }} />
            <div className="my-1.5 h-2 w-full rounded-full bg-subtle lg:hidden" aria-hidden>
              <div className="h-full rounded-full bg-brand-ink" style={{ ...color, width: `${ancho}%` }} />
            </div>
            <p className="text-xs text-text-3 lg:mt-3">
              {ver === "cifras" ? `${paso.reached} de ${cohortWinRate.sample} llegaron aquí`
                : pasa && pasa.value !== null ? `${pasa.value} % pasa ${textoMuestra(pasa, "prospectos", "prospecto")}`
                : paso.kind === "won" ? `${paso.reached} en venta` : "Sin avance medible"}
              {ver === "tasas" && caida === i && <span className="mt-1 block font-semibold text-warning-text">Mayor caída</span>}
            </p>
          </li>;
        })}
      </ol>
    ) : <p className="py-4 text-sm text-text-3">No hay prospectos nuevos en este periodo.</p>}

    <p className="mt-4 border-t pt-3 text-xs text-text-3">
      Ahora mismo hay <strong className="text-foreground">{dinero(pipeline.openCents)}</strong> en el Pipeline · {pipeline.openCount} tratos abiertos, {pipeline.withoutAmount} sin monto.
    </p>
    {pipeline.otherCurrency > 0 && <p className="mt-2 rounded-lg border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
      {pipeline.otherCurrency} tratos con monto en otra moneda no suman al dinero abierto.
    </p>}
    <SeccionPlegable titulo="Detalle del Pipeline" secundaria alRas defaultOpen={!conPedidos}>
      <dl className="grid gap-2 border-t pt-3 text-xs sm:grid-cols-2">
        <Cifra etiqueta="Tratos ganados del periodo" cifras={kpis.won} />
        <Cifra etiqueta="Dinero ganado" cifras={kpis.wonCents} formato={dinero} />
        <Cifra etiqueta="Prospectos nuevos" cifras={kpis.newLeads} />
        <Cifra etiqueta="Tratos perdidos del periodo" cifras={kpis.lost} />
        <div><dt>Cierre entre los tratos cerrados</dt><dd className="font-semibold">
          {kpis.winRate.value === null ? "Sin tratos cerrados" : `${kpis.winRate.value} % ${textoMuestra(kpis.winRate, "tratos cerrados", "trato cerrado")}`}
        </dd></div>
        <div><dt>Ticket de tratos ganados</dt><dd className="font-semibold">{importeResultados(kpis.avgTicketCents, currency)}</dd></div>
      </dl>
      <div className="mt-4 grid gap-4 border-t py-3 text-xs sm:grid-cols-2">
        <div>
          <h4 className="mb-1 font-bold">Días por etapa</h4>
          {data.timing.length === 0 && <p className="text-text-3">Aún no hay tiempos que medir.</p>}
          <ul className="space-y-1">{data.timing.map((t, i) => <li key={t.stageId ?? i}>
            {t.name} · {t.avgDays === null ? "—" : `${formatearDias(t.avgDays)} de media (${t.sample} movimientos)`}
          </li>)}</ul>
          {data.timeToWinDays !== null && <p className="mt-2">Del primer contacto al cierre: <strong>{formatearDias(data.timeToWinDays)}</strong>.</p>}
          {data.completeFrom && <p className="mt-2 text-text-3">Historial incompleto: los tiempos solo usan movimientos registrados desde el {formatearFecha(data.completeFrom, { zona })}.</p>}
        </div>
        <div>
          <h4 className="mb-1 font-bold">Motivos de pérdida</h4>
          {data.lossReasons.length === 0 && <p className="text-text-3">Aún no hay tratos perdidos.</p>}
          <ul className="space-y-1">{data.lossReasons.map((r) => <li key={r.reason}>{r.label} · <strong>{r.count}</strong></li>)}</ul>
        </div>
      </div>
    </SeccionPlegable>
    {!conPedidos && <div className="mt-3 border-t pt-4"><SerieChart data={data} anterior={anterior} comparar={comparar} onComparar={onComparar} currency={currency} /></div>}
  </section>;
}

function Cifra({ etiqueta, cifras, formato = String }: { etiqueta: string; cifras: Comparable; formato?: (n: number) => string }) {
  const c = comparacionEnPalabras(cifras, { formatoAnterior: formato });
  return <div><dt>{etiqueta}</dt><dd className="font-semibold">{formato(cifras.current)} <span className="font-normal text-text-3">· {c?.texto ?? `Antes ${formato(cifras.previous)}`}</span></dd></div>;
}
