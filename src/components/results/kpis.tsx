"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { RateDto, SalesBlockDto } from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  comparacionEnPalabras,
  textoMuestra,
  trazoMini,
  type Tono,
} from "./resultados";

/**
 * #14 — Cuatro cifras, blancas con borde fino. La principal (Dinero ganado)
 * es más ancha y más grande; cada tarjeta usa su mitad derecha con
 * información, no con adorno:
 *  - mini gráfica de la serie del periodo (decorativa, sin ejes) si hay al
 *    menos dos días con datos; si no cabe o no hay serie, la cifra ocupa todo;
 *  - Tasa de cierre: barra ganados/perdidos con sus dos números.
 * La comparación va en palabras con su valor anterior real; sin base previa
 * no se pinta nada. El tono nunca es solo color: flecha + «más/menos».
 */
export function KpiRow({
  data,
  currency,
  secundario = false,
}: {
  data: SalesBlockDto;
  currency: string;
  /** Con pedidos disponibles el pipeline va debajo, más discreto y sin tarjeta principal. */
  secundario?: boolean;
}) {
  const money = (c: number | null) => formatMoneyCents(c, currency) ?? "—";
  const k = data.kpis;
  const serie = data.series;

  const tarjetas = [
    {
      clave: "dinero",
      label: data.pedidos ? "Ganado en Pipeline" : "Dinero ganado",
      valor: money(k.wonCents.current),
      principal: !secundario,
      comparacion: comparacionEnPalabras(k.wonCents, { formatoAnterior: (v) => money(v) }),
      extra:
        k.avgTicketCents !== null
          ? `Ticket promedio ${money(k.avgTicketCents)}`
          : undefined,
      serie: serie.map((s) => s.wonCents),
    },
    {
      clave: "tratos",
      label: "Tratos ganados",
      valor: String(k.won.current),
      principal: false,
      comparacion: comparacionEnPalabras(k.won),
      serie: serie.map((s) => s.won),
    },
    {
      clave: "prospectos",
      label: "Prospectos nuevos",
      valor: String(k.newLeads.current),
      principal: false,
      comparacion: comparacionEnPalabras(k.newLeads),
      serie: serie.map((s) => s.newLeads),
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1fr_1fr]">
      {tarjetas.map((t) => (
        <TarjetaCifra
          key={t.clave}
          label={t.label}
          valor={t.valor}
          principal={t.principal}
          comparacion={t.comparacion}
          extra={t.extra}
          serie={t.serie}
          compacto={secundario}
        />
      ))}
      <TarjetaTasa rate={k.winRate} ganados={k.won.current} perdidos={k.lost.current} compacto={secundario} />
    </div>
  );
}

type TarjetaBase = {
  label: string;
  valor: string;
  principal?: boolean;
};

export function Marco({
  label,
  valor,
  principal = false,
  compacto = false,
  lateral,
  children,
  className,
  claseValor: claseValorFija,
  llenarAncho = false,
}: TarjetaBase & { lateral?: React.ReactNode; children?: React.ReactNode; compacto?: boolean; className?: string; claseValor?: string; llenarAncho?: boolean }) {
  const largo = valor.length;
  const claseValor = claseValorFija ?? (compacto
    ? largo <= 10
      ? "text-[20px]"
      : largo <= 13
        ? "text-[17px]"
        : "text-[15px]"
    : principal
      ? largo <= 10
        ? "text-[30px] sm:text-[32px]"
        : largo <= 12
          ? "text-[25px] sm:text-[27px]"
          : "text-[21px] sm:text-[22px]"
      : largo <= 8
        ? "text-[24px]"
        : largo <= 11
          ? "text-[21px]"
          : "text-[19px]");
  return (
    <article
      className={cn(
        "flex h-full min-w-0 flex-col rounded-xl border border-border-strong bg-card px-3.5 py-3",
        principal && "card-principal sm:col-span-2 xl:col-span-1",
        className
      )}
    >
      <p className="text-xs font-semibold text-text-2">{label}</p>
      <div
        className={cn(
          "mt-1.5 flex min-w-0 flex-1 justify-between gap-2.5",
          llenarAncho ? "items-stretch" : "items-start"
        )}
      >
        <div className={cn("min-w-0", llenarAncho && "flex flex-1 flex-col")}>
          <p
            className={cn(
              "whitespace-nowrap font-bold leading-none tracking-tight tabular-nums",
              claseValor
            )}
          >
            {valor}
          </p>
          {children}
        </div>
        {lateral}
      </div>
    </article>
  );
}

export function TrazoLateral({
  serie,
  valor,
  ancho = "lateral",
}: {
  serie: number[];
  valor: string;
  /** `fijo` = 96 px anclada abajo en una tarjeta de pedidos; no compite con el texto. */
  ancho?: "lateral" | "fijo";
}) {
  // En un KPI lateral una cifra muy larga ($1,234,567.89) no deja aire para
  // la gráfica: se queda sola y no se parte. Anclada abajo eso no aplica.
  const trazo = ancho === "fijo" || valor.length <= 11 ? trazoMini(serie) : null;
  if (!trazo) return null;
  return (
    <div
      className={cn(
        "shrink-0",
        ancho === "fijo" ? "w-24" : "w-[38%] min-w-[52px] max-w-[104px] self-end"
      )}
      aria-hidden
    >
      <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="block h-9 w-full">
        <path d={trazo.area} fill="var(--accent)" fillOpacity={0.1} />
        <path
          d={trazo.linea}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={1.8}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

function TarjetaCifra({
  label,
  valor,
  principal = false,
  compacto = false,
  comparacion,
  extra,
  serie,
}: TarjetaBase & {
  compacto?: boolean;
  comparacion: ReturnType<typeof comparacionEnPalabras>;
  extra?: string;
  serie: number[];
}) {
  const lateral = <TrazoLateral serie={serie} valor={valor} />;

  return (
    <Marco label={label} valor={valor} principal={principal} compacto={compacto} lateral={lateral}>
      {comparacion && <ComparacionLinea c={comparacion} />}
      {extra && <p className="mt-1 text-[11.5px] text-text-3">{extra}</p>}
    </Marco>
  );
}

export function ComparacionLinea({ c }: { c: ReturnType<typeof comparacionEnPalabras> }) {
  if (!c) return null;
  const color: Record<Tono, string> = {
    mejor: "text-success-text",
    peor: "text-danger-text",
    neutro: "text-text-3",
  };
  const Icono = c.direccion === "sube" ? ArrowUpRight : c.direccion === "baja" ? ArrowDownRight : ArrowRight;
  return (
    <p className={cn("mt-2 flex items-center gap-1 text-[11.5px] font-medium", color[c.tono])}>
      {c.direccion !== "sin" && <Icono className="h-3.5 w-3.5 shrink-0" aria-hidden />}
      <span className="whitespace-nowrap">{c.texto}</span>
    </p>
  );
}

function TarjetaTasa({
  rate,
  ganados,
  perdidos,
  compacto = false,
}: {
  rate: RateDto;
  ganados: number;
  perdidos: number;
  compacto?: boolean;
}) {
  const total = ganados + perdidos;
  const valor = rate.value === null ? "—" : `${rate.value} %`;
  const lateral = total > 0 ? (
    <div className="shrink-0 self-end">
      <div
        className="flex h-1.5 w-full overflow-hidden rounded-full bg-subtle"
        aria-hidden
      >
        <span
          className="h-full bg-success"
          style={{ width: `${(ganados / total) * 100}%` }}
        />
        <span
          className="h-full bg-border-strong"
          style={{ width: `${(perdidos / total) * 100}%` }}
        />
      </div>
      <p className="mt-1.5 whitespace-nowrap text-right text-[11px] leading-tight text-text-3 tabular-nums">
        {ganados} {ganados === 1 ? "ganado" : "ganados"} · {perdidos} {perdidos === 1 ? "perdido" : "perdidos"}
      </p>
    </div>
  ) : null;

  return (
    <Marco label="Tasa de cierre" valor={valor} lateral={lateral} compacto={compacto}>
      {rate.value === null ? (
        <p className="mt-2 text-[11.5px] text-text-3">sin tratos cerrados en el periodo</p>
      ) : (
        <p className={cn("mt-2 text-[11.5px]", rate.reliable ? "text-text-3" : "text-text-3 opacity-80")}>
          {textoMuestra(rate, "tratos cerrados", "trato cerrado")}
        </p>
      )}
    </Marco>
  );
}
