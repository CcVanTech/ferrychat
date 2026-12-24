"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DIAS_SEMANA,
  diasDelMes,
  diasDelRango,
  diaElegible,
  fechaCompleta,
  fechaLegible,
  mesDe,
  moverMes,
  nombreMes,
  posicionEnRango,
  rejillaDelMes,
  rangoVisible,
  type Extremo,
  type RangoFechas,
} from "@/lib/resultados-calendario";

/**
 * #14 — Calendario de rango: un mes en español, semana desde lunes.
 *
 * El rango se elige en dos toques: «Desde» fija el inicio y pasa a «Hasta»;
 * «Hasta» cierra el rango (si quedó antes que el inicio, se intercambian).
 * Nada posterior a `hoy` (el del negocio, no el del navegador) ni más de 366
 * días es elegible. Solo se pinta; las reglas viven en
 * `@/lib/resultados-calendario`.
 */
export function CalendarioRango({
  rango,
  extremo,
  hoy,
  onElegir,
}: {
  /** Borrador actual (puede tener from > to mientras se elige «Hasta»). */
  rango: RangoFechas;
  extremo: Extremo;
  /** Fecha civil de hoy en la zona del negocio. */
  hoy: string;
  /** Día tocado/elegido; el padre aplica las reglas y actualiza el borrador. */
  onElegir: (dia: string) => void;
}) {
  const inicial = extremo === "from" ? rango.from : rango.to;
  const [foco, setFoco] = useState(inicial);
  const [vista, setVista] = useState<{ anio: number; mes: number }>(() => {
    const p = mesDe(inicial);
    return { anio: p.anio, mes: p.mes };
  });
  const botones = useRef(new Map<string, HTMLButtonElement>());
  const autoFoco = useRef(false);

  const visibles = useMemo(() => rejillaDelMes(vista.anio, vista.mes), [vista]);
  const visible = rangoVisible(rango);
  const activo = extremo === "from" ? "inicio" : "fin";

  // El foco entra en el día que se está editando al abrir el calendario
  // (el padre lo remonta con `key` al abrir o cambiar de extremo). Al pasar de
  // «Desde» a «Hasta» tras elegir un día NO se reinicia: se sigue en el mismo
  // mes y con el foco en el día recién tocado.
  useEffect(() => {
    autoFoco.current = true;
  }, []);

  useEffect(() => {
    if (!autoFoco.current) return;
    autoFoco.current = false;
    botones.current.get(foco)?.focus();
  }, [foco, vista]);

  function irA(dia: string | null, conFoco = true) {
    if (!dia) return;
    autoFoco.current = conFoco;
    const p = mesDe(dia);
    if (p.anio !== vista.anio || p.mes !== vista.mes) setVista(p);
    setFoco(dia);
  }

  function teclear(e: React.KeyboardEvent<HTMLDivElement>) {
    const p = mesDe(foco);
    let destino: string | null = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const delta = e.key === "ArrowRight" ? 1 : -1;
      destino = paso(foco, delta, rango, extremo, hoy);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const delta = e.key === "ArrowDown" ? 7 : -7;
      destino = paso(foco, delta, rango, extremo, hoy);
    } else if (e.key === "Home" || e.key === "End") {
      // Inicio/fin de la semana visible (lunes a domingo).
      const i = visibles.indexOf(foco);
      if (i >= 0) {
        const fila = Math.floor(i / 7);
        const semana = visibles.slice(fila * 7, fila * 7 + 7).filter((d): d is string => !!d);
        const orden = e.key === "Home" ? semana : [...semana].reverse();
        destino = orden.find((d) => diaElegible(rango, extremo, d, { hoy })) ?? null;
      }
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      const delta = e.key === "PageDown" ? 1 : -1;
      const m = moverMes(p.anio, p.mes, delta);
      const dia = Math.min(p.dia, diasDelMes(m.anio, m.mes));
      let cand = `${m.anio}-${String(m.mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
      if (cand > hoy) cand = hoy;
      destino = diaElegible(rango, extremo, cand, { hoy }) ? cand : paso(cand, delta, rango, extremo, hoy);
    } else {
      return;
    }
    if (!destino) return;
    e.preventDefault();
    irA(destino);
  }

  const siguienteMes = moverMes(vista.anio, vista.mes, 1);
  const puedeAvanzar = `${siguienteMes.anio}-${String(siguienteMes.mes).padStart(2, "0")}-01` <= hoy;

  return (
    <div
      className="rounded-lg border border-border bg-background p-2.5"
      data-calendario=""
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Mes anterior"
          onClick={() => setVista(moverMes(vista.anio, vista.mes, -1))}
          className="flex h-10 w-10 items-center justify-center rounded-md text-text-2 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <p className="text-sm font-semibold" aria-live="polite">
          {nombreMes(vista.anio, vista.mes)}
        </p>
        <button
          type="button"
          aria-label="Mes siguiente"
          disabled={!puedeAvanzar}
          onClick={() => setVista(moverMes(vista.anio, vista.mes, 1))}
          className="flex h-10 w-10 items-center justify-center rounded-md text-text-2 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div
        role="grid"
        aria-label={`Calendario del mes de ${nombreMes(vista.anio, vista.mes)}`}
        aria-readonly="false"
        onKeyDown={teclear}
      >
        <div role="row" className="grid grid-cols-7">
          {DIAS_SEMANA.map((d) => (
            <span
              key={d}
              role="columnheader"
              aria-label={d}
              className="pb-1 text-center font-mono text-[10px] uppercase tracking-wide text-text-3"
            >
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {visibles.map((dia, i) => {
            if (!dia) return <span key={`h-${i}`} className="h-10 sm:h-9" aria-hidden />;
            const pos = posicionEnRango(rango, dia);
            const extremoDia = pos === "from" || pos === "to";
            const elegible = diaElegible(rango, extremo, dia, { hoy });
            const esHoy = dia === hoy;
            const p = mesDe(dia);
            return (
              <button
                key={dia}
                ref={(el) => {
                  if (el) botones.current.set(dia, el);
                  else botones.current.delete(dia);
                }}
                type="button"
                role="gridcell"
                aria-selected={extremoDia}
                aria-current={esHoy ? "date" : undefined}
                aria-label={`${fechaCompleta(dia)}${esHoy ? ", hoy" : ""}${
                  pos === "from" ? ", inicio del rango" : pos === "to" ? ", fin del rango" : ""
                }${elegible ? "" : ", no disponible"}`}
                disabled={!elegible}
                tabIndex={dia === foco ? 0 : -1}
                onClick={() => {
                  onElegir(dia);
                  autoFoco.current = true;
                  setFoco(dia);
                }}
                className={cn(
                  "flex h-10 items-center justify-center rounded-md text-[13px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9",
                  extremoDia && "bg-brand font-semibold text-brand-fg hover:bg-brand-hover",
                  pos === "medio" && "bg-brand-tint text-foreground hover:bg-accent",
                  !extremoDia && pos !== "medio" && "text-foreground hover:bg-accent",
                  !elegible && "cursor-not-allowed text-text-4 opacity-70 hover:bg-transparent",
                  esHoy && !extremoDia && pos !== "medio" && "ring-1 ring-inset ring-brand",
                  dia === foco && "outline-none focus-visible:ring-2 focus-visible:ring-ring"
                )}
              >
                <span className="sr-only">{p.dia} de </span>
                {p.dia}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2 text-[11px] text-text-3">
        <span>
          Editando <strong className="font-semibold text-foreground">{activo === "inicio" ? "Desde" : "Hasta"}</strong>
          {" · "}
          {fechaLegible(visible.from)} – {fechaLegible(visible.to)}
        </span>
        <span className="tabular-nums">{diasDelRango(visible)} días</span>
      </p>
    </div>
  );
}

/** Mueve el foco hasta el día elegible más cercano en la dirección `delta`. */
function paso(
  desde: string,
  delta: number,
  rango: RangoFechas,
  extremo: Extremo,
  hoy: string
): string | null {
  let actual = desde;
  for (let i = 0; i < 800; i += 1) {
    const p = mesDe(actual);
    const d = new Date(Date.UTC(p.anio, p.mes - 1, Number(actual.slice(8, 10)) + Math.sign(delta)));
    actual = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    if (actual > hoy) return null;
    if (diaElegible(rango, extremo, actual, { hoy })) return actual;
  }
  return null;
}
