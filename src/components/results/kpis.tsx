"use client";

import { useId } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Handshake,
  Target,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { RateDto, SalesBlockDto } from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  comparacionEnPalabras,
  partesImporte,
  tamanoImporteImportante,
  textoMuestra,
  trazoMini,
  type Tono,
} from "./resultados";

/**
 * #14 — Tarjetas de cifras de Resultados, estilo «Lienzo»: nombre e icono,
 * importe con los decimales chicos, píldora de variación y la serie del periodo
 * como fondo de la mitad derecha (decorativa, sin ejes; solo si hay al menos dos
 * días con datos). Tasa de cierre lleva en su lugar la barra ganados/perdidos.
 *
 * La píldora resume («+12 %»); el valor anterior va en su `title` y en el texto
 * para lector de pantalla. Sin base previa no se pinta nada. El tono nunca es
 * solo color: flecha + signo.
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
      icono: Wallet,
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
      icono: Handshake,
      valor: String(k.won.current),
      principal: false,
      comparacion: comparacionEnPalabras(k.won),
      serie: serie.map((s) => s.won),
    },
    {
      clave: "prospectos",
      label: "Prospectos nuevos",
      icono: UserPlus,
      valor: String(k.newLeads.current),
      principal: false,
      comparacion: comparacionEnPalabras(k.newLeads),
      serie: serie.map((s) => s.newLeads),
    },
  ];

  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 xl:gap-3.5",
        secundario ? "xl:grid-cols-4" : "xl:grid-cols-[1.35fr_1fr_1fr_1fr]"
      )}
    >
      {tarjetas.map((t) => (
        <Marco
          key={t.clave}
          label={t.label}
          icono={t.icono}
          valor={t.valor}
          principal={t.principal}
          compacto={secundario}
          serie={t.serie}
          detalle={t.extra && <p className="text-[11.5px] text-text-3">{t.extra}</p>}
          pie={t.comparacion && <Variacion c={t.comparacion} />}
        />
      ))}
      <TarjetaTasa rate={k.winRate} ganados={k.won.current} perdidos={k.lost.current} compacto={secundario} />
    </div>
  );
}

export function Marco({
  label,
  icono: Icono,
  valor,
  principal = false,
  compacto = false,
  serie,
  detalle,
  pie,
  className,
  claseValor: claseValorFija,
}: {
  label: string;
  icono: LucideIcon;
  valor: string;
  principal?: boolean;
  /** Fila secundaria (Pipeline debajo de Pedidos): misma tarjeta, más baja. */
  compacto?: boolean;
  serie?: number[];
  /** Renglones entre la cifra y el pie; nunca quedan encima de la gráfica. */
  detalle?: React.ReactNode;
  pie?: React.ReactNode;
  className?: string;
  claseValor?: string;
}) {
  const { entero, decimal } = partesImporte(valor);
  const trazo = serie ? trazoMini(serie) : null;
  const claseValor =
    claseValorFija ??
    (compacto
      ? valor.length <= 15
        ? "text-[21px]"
        : "text-[18px]"
      : principal && valor.length <= 15
        ? "text-[27px] sm:text-[30px]"
        : tamanoImporteImportante(valor.length));
  return (
    <article
      className={cn(
        "relative isolate flex h-full min-w-0 flex-col gap-1.5 overflow-hidden rounded-[18px] border bg-popover px-3 pb-2.5 pt-[11px] shadow-sm sm:px-3.5 sm:pb-[11px] sm:pt-3",
        "border-[color:color-mix(in_srgb,var(--accent)_10%,var(--border))]",
        compacto ? "min-h-[116px]" : "min-h-[120px] sm:min-h-[140px]",
        principal && "sm:col-span-2 xl:col-span-1",
        className
      )}
    >
      {trazo && <Fondo trazo={trazo} compacto={compacto} />}
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-[11.5px] font-bold leading-tight text-text-2 sm:text-[12.5px]">
          {label}
        </p>
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-tint text-brand-text sm:h-[30px] sm:w-[30px]"
          aria-hidden
        >
          <Icono className="h-[17px] w-[17px]" strokeWidth={1.8} />
        </span>
      </div>
      <p
        className={cn(
          "whitespace-nowrap font-extrabold leading-[1.08] tracking-[-0.035em] tabular-nums",
          claseValor
        )}
      >
        {entero}
        {decimal && (
          <span className="text-[0.56em] font-bold tracking-[-0.01em] text-text-2">{decimal}</span>
        )}
      </p>
      {detalle && <div className={cn(trazo && "mb-5")}>{detalle}</div>}
      {pie && <div className="mt-auto flex min-h-6 min-w-0 items-center">{pie}</div>}
    </article>
  );
}

/** La serie del periodo como fondo: se desvanece hacia la izquierda, bajo el texto. */
function Fondo({
  trazo,
  compacto,
}: {
  trazo: NonNullable<ReturnType<typeof trazoMini>>;
  compacto: boolean;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-0 -z-10 text-brand-ink opacity-90",
        "[mask-image:linear-gradient(90deg,transparent_20%,currentColor_58%)]",
        compacto ? "h-12" : "h-[52px] sm:h-16"
      )}
      aria-hidden
    >
      <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="block h-full w-full">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity={0.2} />
            <stop offset="1" stopColor="currentColor" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={trazo.area} fill={`url(#${id})`} />
        <path
          d={trazo.linea}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

export function Variacion({
  c,
  sufijo,
}: {
  c: ReturnType<typeof comparacionEnPalabras>;
  /** «vs. anterior», donde hay sitio para decirlo. */
  sufijo?: string;
}) {
  if (!c) return null;
  const color: Record<Tono, string> = {
    mejor: "bg-success-tint text-success-text",
    peor: "bg-danger-tint text-danger-text",
    neutro: "bg-muted text-text-2",
  };
  const Icono = c.direccion === "sube" ? ArrowUpRight : c.direccion === "baja" ? ArrowDownRight : ArrowRight;
  return (
    <p
      title={`Frente al periodo anterior: ${c.texto}`}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-[9px] py-[3px] text-[11px] font-bold leading-tight tabular-nums sm:text-[11.5px]",
        color[c.tono]
      )}
    >
      {c.direccion !== "sin" && <Icono className="h-[13px] w-[13px] shrink-0" aria-hidden />}
      <span aria-hidden>
        {c.corto}
        {sufijo && <span className="font-semibold"> {sufijo}</span>}
      </span>
      <span className="sr-only">Frente al periodo anterior: {c.texto}</span>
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
  return (
    <Marco
      label="Tasa de cierre"
      icono={Target}
      valor={rate.value === null ? "—" : `${rate.value} %`}
      compacto={compacto}
      detalle={
        <p className="text-[11.5px] text-text-3">
          {rate.value === null
            ? "sin tratos cerrados en el periodo"
            : textoMuestra(rate, "tratos cerrados", "trato cerrado")}
        </p>
      }
      pie={
        total > 0 && (
          <div className="w-full">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-subtle" aria-hidden>
              <span className="h-full bg-success" style={{ width: `${(ganados / total) * 100}%` }} />
              <span
                className="h-full bg-border-strong"
                style={{ width: `${(perdidos / total) * 100}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] leading-tight text-text-3 tabular-nums">
              {ganados} {ganados === 1 ? "ganado" : "ganados"} · {perdidos}{" "}
              {perdidos === 1 ? "perdido" : "perdidos"}
            </p>
          </div>
        )
      }
    />
  );
}
