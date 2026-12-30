"use client";

import { useState } from "react";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { Info } from "lucide-react";
import type { AdsBlockDto, RateDto } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { MiniaturaDeAnuncio } from "@/components/anuncio-origen";
import {
  conteosOrigen,
  filasDeOrigen,
  filtrarOrigen,
  textoMuestra,
  type FilaOrigen,
  type FiltroOrigen,
} from "./resultados";
import { OrigenSkeleton } from "./skeleton";

const NOTAS = {
  conv: "Conversaciones que empezaron en el periodo, según el origen capturado en el contacto o el anuncio que las abrió.",
  prosp: "Prospectos (contactos del embudo) creados en el periodo.",
  ganado:
    "Prospectos del periodo que hoy están en la etapa de venta. No es lo mismo que «Tratos ganados»: ahí cuentan los cierres del periodo, aunque el prospecto sea de antes.",
  cierre:
    "Prospectos del periodo que hoy están en venta ÷ prospectos del periodo. Con menos de 10 prospectos es una pista, no una tasa.",
} as const;

type Nota = keyof typeof NOTAS;

/**
 * #14 — «De dónde llegan»: una sola tabla con origen y anuncio juntos.
 *
 * Cada fila es un origen sin anuncio o un anuncio concreto (la fila agregada
 * «Anuncio» solo se usa si no hay anuncios detallados, para no contar doble).
 * Las barras viven dentro de la celda y las notas largas pasan a un «ⓘ» junto
 * al encabezado. La columna «Hoy en venta» mide la cohorte de prospectos del
 * periodo que hoy están en la etapa de venta: distinta de «Tratos ganados» (cierres del
 * periodo); el «ⓘ» lo explica.
 */
export function AdsSection({
  data,
  loading,
  error,
}: {
  data: AdsBlockDto | null;
  loading: boolean;
  error: string | null;
}) {
  const [filtro, setFiltro] = useState<FiltroOrigen>("todos");

  if (!data) {
    if (error) {
      return (
        <section className="rounded-2xl border border-border-strong bg-card p-4 sm:p-5">
          <h3 id="t-origen" className="text-[15px] font-bold tracking-tight">
            De dónde llegan
          </h3>
          <p className="py-6 text-center text-sm text-danger-text" role="status">
            {error}
          </p>
        </section>
      );
    }
    return <OrigenSkeleton />;
  }

  const filas = filasDeOrigen(data);
  const conteos = conteosOrigen(filas);
  const visibles = filtrarOrigen(filas, filtro);
  const maxConv = Math.max(1, ...visibles.map((f) => f.conversations));
  const maxProsp = Math.max(1, ...visibles.map((f) => f.leads));
  const maxGanado = Math.max(1, ...visibles.map((f) => f.won));
  const pctAnuncio = data.adShare.value;
  const prospectos = data.sources.reduce((n, fuente) => n + fuente.leads, 0);
  const porAnuncio = data.sources.find((f) => f.value === "anuncio")?.leads ?? 0;

  const opciones: { id: FiltroOrigen; label: string; n: number }[] = [
    { id: "todos", label: "Todos", n: conteos.todos },
    { id: "anuncio", label: "Con anuncio", n: conteos.anuncio },
    { id: "origen", label: "Sin anuncio", n: conteos.origen },
  ];

  return (
    <section
      aria-label="De dónde llegan"
      aria-busy={loading}
      className={cn(
        "min-w-0 border-y transition-opacity",
        loading && "opacity-60"
      )}
    >
      <SeccionPlegable titulo="De dónde llegan" resumen={`${prospectos} ${prospectos === 1 ? "prospecto" : "prospectos"}, ${porAnuncio} por anuncio`} alRas
        className="[&>button>span:last-of-type]:mr-auto [&>button>span:last-of-type]:ml-0">
      <div className="pb-3">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="mt-0.5 text-xs text-text-3">
            {data.empty
              ? "Por dónde llegan las conversaciones y qué anuncio trae gente que compra."
              : pctAnuncio !== null
                ? `${pctAnuncio} % de las ${data.adShare.sample} conversaciones del periodo llegaron por un anuncio.`
                : `${data.conversations.current} ${data.conversations.current === 1 ? "conversación" : "conversaciones"} en el periodo.`}
          </p>
        </div>
        <div
          role="group"
          aria-label="Filtrar por anuncio"
          className="flex flex-wrap gap-1 rounded-full border border-border-strong bg-subtle p-1"
        >
          {opciones.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={filtro === o.id}
              onClick={() => setFiltro(o.id)}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filtro === o.id
                  ? "bg-foreground text-background"
                  : "text-text-2 hover:bg-accent hover:text-foreground"
              )}
            >
              {o.label}
              <span className="font-mono text-[10.5px] opacity-75">{o.n}</span>
            </button>
          ))}
        </div>
      </div>

      {data.empty ? (
        <p className="py-6 text-center text-sm text-text-3">
          No empezó ninguna conversación en este periodo.
        </p>
      ) : (
        <>
          {/* Teléfono: una tarjeta por origen/anuncio; los números no se pelean por cuatro columnas. */}
          <ul className="divide-y divide-border sm:hidden">
            {visibles.length === 0 ? (
              <li className="py-6 text-center text-sm text-text-3">
                Sin conversaciones con ese filtro en el periodo.
              </li>
            ) : (
              visibles.map((f) => (
                <TarjetaOrigen key={f.key} fila={f} maxConv={maxConv} maxProsp={maxProsp} maxGanado={maxGanado} />
              ))
            )}
          </ul>

          <div className="hidden sm:block">
        <table className="w-full table-fixed border-collapse text-[12px] sm:text-[13.5px]">
          <caption className="sr-only">
            Origen y anuncio de las conversaciones del periodo, con conversaciones, prospectos,
            prospectos que hoy están en la etapa de venta y tasa de cierre
          </caption>
          <thead>
            <tr className="border-b border-border-strong text-[10.5px] text-text-3 sm:text-[11.5px]">
              <th scope="col" className="w-[34%] pb-1.5 pr-2 text-left font-medium">
                Origen y anuncio
              </th>
              <th scope="col" className="w-[16.5%] px-1 pb-1.5 text-right align-bottom font-medium">
                <Cabecera nota="conv" etiqueta="Conversaciones" />
              </th>
              <th scope="col" className="w-[16.5%] px-1 pb-1.5 text-right align-bottom font-medium">
                <Cabecera nota="prosp" etiqueta="Prospectos" />
              </th>
              <th scope="col" className="w-[16.5%] px-1 pb-1.5 text-right align-bottom font-medium">
                <Cabecera nota="ganado" etiqueta="Hoy en venta" />
              </th>
              <th scope="col" className="w-[16.5%] pl-1 pb-1.5 text-right align-bottom font-medium">
                <Cabecera nota="cierre" etiqueta="Cierre" />
              </th>
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-sm text-text-3">
                  Sin conversaciones con ese filtro en el periodo.
                </td>
              </tr>
            ) : (
              visibles.map((f) => (
                <Fila
                  key={f.key}
                  fila={f}
                  maxConv={maxConv}
                  maxProsp={maxProsp}
                  maxGanado={maxGanado}
                />
              ))
            )}
          </tbody>
        </table>
          </div>
        </>
      )}
      </div>
      </SeccionPlegable>
    </section>
  );
}

function Cabecera({ nota, etiqueta }: { nota: Nota; etiqueta: string }) {
  return (
    <span className="inline-flex items-start justify-end gap-0.5 leading-tight">
      <span>{etiqueta}</span>
      <Tooltip texto={NOTAS[nota]}>
        {(describedBy) => (
          <button
            type="button"
            aria-label={`Qué significa «${etiqueta}»`}
            aria-describedby={describedBy}
            className="-mt-0.5 inline-flex h-6 w-5 shrink-0 items-center justify-center rounded text-text-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Info className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </Tooltip>
    </span>
  );
}

function Fila({
  fila,
  maxConv,
  maxProsp,
  maxGanado,
}: {
  fila: FilaOrigen;
  maxConv: number;
  maxProsp: number;
  maxGanado: number;
}) {
  return (
    <tr className="border-b border-border last:border-b-0">
      <th scope="row" className="py-2 pr-2 text-left align-middle font-normal">
        <span className="flex min-w-0 items-center gap-2">
          {fila.tipo === "anuncio" && (
            <span className="hidden shrink-0 sm:block">
              <MiniaturaDeAnuncio
                imageAssetId={fila.imageAssetId}
                alt={`Creativo: ${fila.titulo}`}
              />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span
              className="block truncate font-semibold leading-snug"
              title={fila.titulo}
            >
              {fila.titulo}
            </span>
            <span
              className="block truncate text-[11px] leading-snug text-text-3 sm:text-[11.5px]"
              title={fila.etiqueta}
            >
              {fila.etiqueta}
            </span>
          </span>
        </span>
      </th>
      <td className="px-1 py-2 align-middle">
        <CeldaBarra valor={fila.conversations} max={maxConv} texto={String(fila.conversations)} />
      </td>
      <td className="px-1 py-2 align-middle">
        <CeldaBarra valor={fila.leads} max={maxProsp} texto={String(fila.leads)} />
      </td>
      <td className="px-1 py-2 align-middle">
        <CeldaBarra valor={fila.won} max={maxGanado} texto={String(fila.won)} />
      </td>
      <td className="pl-1 py-2 align-middle">
        <CeldaTasa rate={fila.winRate} />
      </td>
    </tr>
  );
}

function CeldaBarra({ valor, max, texto }: { valor: number; max: number; texto: string }) {
  return (
    <div className="flex min-w-0 flex-col items-end gap-1">
      <span className="whitespace-nowrap font-medium tabular-nums">{texto}</span>
      <span className="h-1 w-full overflow-hidden rounded-full bg-subtle" aria-hidden>
        <span
          className="block h-full rounded-full bg-text-3"
          style={{ width: `${valor === 0 ? 0 : Math.max(4, (valor / max) * 100)}%` }}
        />
      </span>
    </div>
  );
}

function CeldaTasa({ rate }: { rate: RateDto }) {
  if (rate.value === null) {
    return <span className="block whitespace-nowrap text-right text-text-3">—</span>;
  }
  return (
    <div
      className="flex min-w-0 flex-col items-end gap-0.5"
      title={`${rate.value} % ${textoMuestra(rate, "prospectos")}`}
    >
      <span
        className={cn(
          "whitespace-nowrap font-semibold tabular-nums",
          !rate.reliable && "text-text-3"
        )}
      >
        {rate.value} %
      </span>
      <span className={cn("whitespace-nowrap text-[10.5px] tabular-nums text-text-3", !rate.reliable && "opacity-75")}>
        de {rate.sample}
        <span className="sr-only"> prospectos{rate.reliable ? "" : ", muestra chica"}</span>
      </span>
      <span className="h-1 w-full overflow-hidden rounded-full bg-subtle" aria-hidden>
        <span
          className={cn("block h-full rounded-full", rate.reliable ? "bg-text-3" : "bg-text-4")}
          style={{ width: `${Math.min(100, rate.value)}%` }}
        />
      </span>
    </div>
  );
}


function TarjetaOrigen({
  fila,
  maxConv,
  maxProsp,
  maxGanado,
}: {
  fila: FilaOrigen;
  maxConv: number;
  maxProsp: number;
  maxGanado: number;
}) {
  const r = fila.winRate;
  return (
    <li className="py-3">
      <div className="flex min-w-0 items-center gap-2">
        {fila.tipo === "anuncio" && (
          <MiniaturaDeAnuncio imageAssetId={fila.imageAssetId} alt={`Creativo: ${fila.titulo}`} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-snug" title={fila.titulo}>
            {fila.titulo}
          </span>
          <span className="block truncate text-[11px] leading-snug text-text-3" title={fila.etiqueta}>
            {fila.etiqueta}
          </span>
        </span>
      </div>
      <dl className="mt-2 grid grid-cols-4 gap-x-2">
        <DatoTarjeta etiqueta="Conversaciones" valor={String(fila.conversations)} pct={(fila.conversations / maxConv) * 100} />
        <DatoTarjeta etiqueta="Prospectos" valor={String(fila.leads)} pct={(fila.leads / maxProsp) * 100} />
        <DatoTarjeta etiqueta="Hoy en venta" valor={String(fila.won)} pct={(fila.won / maxGanado) * 100} />
        <DatoTarjeta
          etiqueta="Cierre"
          valor={r.value === null ? "—" : `${r.value} %`}
          sub={r.value === null ? undefined : `de ${r.sample}`}
          pct={r.value ?? 0}
          atenuado={r.value !== null && !r.reliable}
          nota={`${r.value ?? 0} % ${textoMuestra(r, "prospectos")}`}
        />
      </dl>
    </li>
  );
}

function DatoTarjeta({
  etiqueta,
  valor,
  sub,
  pct,
  atenuado,
  nota,
}: {
  etiqueta: string;
  valor: string;
  sub?: string;
  pct: number;
  atenuado?: boolean;
  nota?: string;
}) {
  return (
    <div className="min-w-0 text-center" title={nota}>
      <dt className="text-[10px] leading-tight text-text-3">{etiqueta}</dt>
      <dd
        className={cn(
          "mt-0.5 whitespace-nowrap text-[13px] font-semibold tabular-nums",
          atenuado && "text-text-3"
        )}
      >
        {valor}
      </dd>
      {sub && (
        <dd className={cn("whitespace-nowrap text-[10px] text-text-3 tabular-nums", atenuado && "opacity-75")}>
          {sub}
        </dd>
      )}
      <dd className="mt-1 h-1 w-full overflow-hidden rounded-full bg-subtle" aria-hidden>
        <span
          className={cn("block h-full rounded-full", atenuado ? "bg-text-4" : "bg-text-3")}
          style={{ width: `${valor === "—" ? 0 : Math.min(100, Math.max(0, pct))}%` }}
        />
      </dd>
    </div>
  );
}
