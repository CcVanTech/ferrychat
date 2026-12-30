"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { CalendarDays, ChevronDown, Clock } from "lucide-react";
import { addDaysISO } from "@/lib/time/slots";
import { cn } from "@/lib/utils";
import {
  elegirDia,
  fechaLegible,
  MAX_DIAS_RANGO,
  type Extremo,
  type RangoFechas,
} from "@/lib/resultados-calendario";
import { CalendarioRango } from "./calendario-rango";

export type Range = RangoFechas;

/**
 * #14 — Control único de periodo: una píldora que resume el rango y abre el
 * menú con atajos, las dos fechas y el calendario.
 *
 * Los atajos aplican y cierran. «Desde» y «Hasta» abren un calendario de mes
 * dentro del mismo menú: tocar «Desde» edita el inicio y pasa solo a «Hasta»;
 * al completar el rango se pide una sola vez (no en cada toque). Esc cierra
 * primero el calendario, luego el menú, y devuelve el foco.
 *
 * Todo se calcula sobre el «hoy» del NEGOCIO (`today`), que llega resuelto
 * del servidor: con la fecha del navegador, un dueño de noche en otra zona
 * pediría un rango que no es el suyo.
 */
export function PeriodPicker({
  value,
  onChange,
  today,
  timezone,
}: {
  value: Range;
  onChange: (r: Range) => void;
  /** `YYYY-MM-DD` de hoy en la zona del negocio. */
  today: string;
  timezone: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [cal, setCal] = useState<{ extremo: Extremo; draft: Range } | null>(null);
  const [sesionCal, setSesionCal] = useState(0);
  const [aviso, setAviso] = useState("");
  const idBase = useId();
  const menuId = `${idBase}-menu`;
  const pill = useRef<HTMLButtonElement>(null);
  const btnDesde = useRef<HTMLButtonElement>(null);
  const btnHasta = useRef<HTMLButtonElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const atajos = shortcuts(today);
  const activo = atajos.find((a) => a.range.from === value.from && a.range.to === value.to);
  const nombre = activo ? NOMBRE_LARGO[activo.label] ?? activo.label : "Periodo personalizado";
  const resumen = `${nombre} · ${corto(value.from)} – ${corto(value.to)}`;

  function cerrarMenu(devolverFoco = true) {
    setAbierto(false);
    setCal(null);
    setAviso("");
    if (devolverFoco) pill.current?.focus();
  }

  function cerrarCalendario() {
    const extremo = cal?.extremo;
    setCal(null);
    setAviso("");
    if (extremo === "to") btnHasta.current?.focus();
    else btnDesde.current?.focus();
  }

  function abrirCalendario(extremo: Extremo) {
    setCal({ extremo, draft: { from: value.from, to: value.to } });
    setSesionCal((n) => n + 1);
    setAviso("");
  }

  function aplicarAtajo(range: Range) {
    onChange(range);
    setAbierto(false);
    setCal(null);
    setAviso(`Periodo: ${fechaLegible(range.from)} a ${fechaLegible(range.to)}`);
    pill.current?.focus();
  }

  function elegir(dia: string) {
    if (!cal) return;
    const res = elegirDia(cal.draft, cal.extremo, dia, { hoy: today });
    if (!res.ok) {
      setAviso(
        res.motivo === "rango_muy_largo"
          ? `El rango máximo es de ${MAX_DIAS_RANGO} días.`
          : res.motivo === "despues_de_hoy"
            ? "No puedes elegir una fecha posterior a hoy."
            : "Esa fecha no es válida."
      );
      return;
    }
    if (res.aplicado) {
      onChange(res.rango);
      setAbierto(false);
      setCal(null);
      setAviso(`Periodo: ${fechaLegible(res.rango.from)} a ${fechaLegible(res.rango.to)}`);
      pill.current?.focus();
      return;
    }
    setCal({ extremo: res.extremo ?? "to", draft: res.rango });
    setAviso(
      `Inicio: ${fechaLegible(res.rango.from)}. Elige la fecha final, no anterior a ${fechaLegible(res.rango.from)} ni posterior a hoy.`
    );
  }

  // Esc: primero el calendario, luego el menú. Un clic fuera cierra todo.
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (cal) cerrarCalendario();
      else cerrarMenu(true);
    };
    const alClic = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) cerrarMenu(false);
    };
    document.addEventListener("keydown", alTeclear, true);
    document.addEventListener("mousedown", alClic);
    return () => {
      document.removeEventListener("keydown", alTeclear, true);
      document.removeEventListener("mousedown", alClic);
    };
  });

  return (
    <div className="relative min-w-0 max-sm:w-full" ref={raiz}>
      <button
        ref={pill}
        type="button"
        data-periodo="pill"
        aria-haspopup="dialog"
        aria-label={resumen}
        aria-expanded={abierto}
        aria-controls={abierto ? menuId : undefined}
        onClick={() => {
          if (abierto) cerrarMenu(true);
          else {
            setAbierto(true);
            setCal(null);
            setAviso("");
          }
        }}
        className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-border-strong bg-card px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:w-full"
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-text-2" aria-hidden />
        <span className="flex-1 truncate text-left">{nombre}</span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-text-2 transition-transform", abierto && "rotate-180")}
          aria-hidden
        />
      </button>

      {/* Anuncio del rango también cuando el menú se cierra. */}
      <span className="sr-only" role="status" aria-live="polite">
        {aviso}
      </span>

      {abierto && (
        <div
          id={menuId}
          role="dialog"
          aria-label="Elegir periodo"
          className="absolute right-0 top-[calc(100%+8px)] z-40 max-h-[min(600px,calc(100vh-88px))] w-[min(360px,calc(100vw-24px))] overflow-y-auto rounded-2xl border border-border-strong bg-popover p-3 shadow-pop max-sm:left-0 max-sm:right-auto max-sm:px-2"
        >
          <p className="mb-1.5 px-1 font-mono text-[10.5px] uppercase tracking-[0.09em] text-text-3">
            Atajos
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Atajos de periodo">
            {atajos.map((a) => (
              <button
                key={a.label}
                type="button"
                aria-pressed={activo?.label === a.label}
                onClick={() => aplicarAtajo(a.range)}
                className={cn(
                  "min-h-11 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activo?.label === a.label
                    ? "border-transparent bg-foreground text-background"
                    : "border-border-strong bg-background text-foreground hover:bg-accent"
                )}
              >
                {a.label}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <BotonFecha
              ref={btnDesde}
              etiqueta="Desde"
              fecha={value.from}
              abierto={cal?.extremo === "from"}
              onClick={() => (cal?.extremo === "from" ? cerrarCalendario() : abrirCalendario("from"))}
            />
            <BotonFecha
              ref={btnHasta}
              etiqueta="Hasta"
              fecha={value.to}
              abierto={cal?.extremo === "to"}
              onClick={() => (cal?.extremo === "to" ? cerrarCalendario() : abrirCalendario("to"))}
            />
          </div>

          {cal && (
            <div className="mt-2.5">
              <CalendarioRango
                key={sesionCal}
                rango={cal.draft}
                extremo={cal.extremo}
                hoy={today}
                onElegir={elegir}
              />
            </div>
          )}

          <p className="mt-3 flex items-start gap-1.5 border-t border-border px-1 pt-2.5 text-[11.5px] leading-snug text-text-3">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold text-text-2">Días en {timezone}</strong>
              <br />
              El periodo se cuenta en la zona horaria del negocio.
            </span>
          </p>
        </div>
      )}
    </div>
  );
}

const BotonFecha = ({
  ref,
  etiqueta,
  fecha,
  abierto,
  onClick,
}: {
  ref: RefObject<HTMLButtonElement | null>;
  etiqueta: string;
  fecha: string;
  abierto: boolean;
  onClick: () => void;
}) => (
  <button
    ref={ref}
    type="button"
    aria-label={`${etiqueta}: ${fechaLegible(fecha)}. Abrir calendario`}
    aria-expanded={abierto}
    onClick={onClick}
    className={cn(
      "flex min-h-11 min-w-0 flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      abierto
        ? "border-foreground bg-accent"
        : "border-border-strong bg-background hover:bg-accent"
    )}
  >
    <span className="font-mono text-[10px] uppercase tracking-wide text-text-3">{etiqueta}</span>
    <span className="flex w-full items-center justify-between gap-1.5 text-[13px] font-semibold tabular-nums">
      <span className="truncate">{fechaLegible(fecha)}</span>
      <CalendarDays className="h-3.5 w-3.5 shrink-0 text-text-2" aria-hidden />
    </span>
  </button>
);

/** Cómo se lee cada atajo en la píldora (el menú conserva la etiqueta corta). */
const NOMBRE_LARGO: Record<string, string> = {
  "7 días": "Últimos 7 días",
  "30 días": "Últimos 30 días",
  "90 días": "Últimos 90 días",
};

/** «24 nov» (sin año) para la píldora. */
function corto(iso: string): string {
  const legible = fechaLegible(iso).split(" ");
  return `${legible[0]} ${legible[1]}`;
}

/**
 * Los atajos se calculan sobre el "hoy" del NEGOCIO, que llega resuelto del
 * servidor: con la fecha del navegador, un dueño revisando de noche desde
 * otra zona pediría un rango que no es el suyo, y el servidor y el cliente
 * pintarían atajos distintos en el primer render.
 */
export function shortcuts(hoy: string): { label: string; range: Range }[] {
  const menos = (n: number) => addDaysISO(hoy, -n);
  const primeroDeMes = `${hoy.slice(0, 8)}01`;
  const finMesPasado = addDaysISO(primeroDeMes, -1);
  const iniMesPasado = `${finMesPasado.slice(0, 8)}01`;

  return [
    { label: "7 días", range: { from: menos(6), to: hoy } },
    { label: "30 días", range: { from: menos(29), to: hoy } },
    { label: "Este mes", range: { from: primeroDeMes, to: hoy } },
    { label: "Mes pasado", range: { from: iniMesPasado, to: finMesPasado } },
    { label: "90 días", range: { from: menos(89), to: hoy } },
  ];
}

/** El rango por defecto: últimos 30 días. */
export function defaultRange(hoy: string): Range {
  return shortcuts(hoy)[1]!.range;
}
