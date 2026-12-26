"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SalesBlockDto } from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  ejeCompacto,
  etiquetaBucket,
  indicesDeMarcas,
  techoBonito,
} from "./resultados";

type ClaveSerie = "dinero" | "prospectos" | "tratos" | "vendido" | "cobrado";

/**
 * #14 — Una sola gráfica ancha con selector de serie. La serie del periodo
 * anterior (pedida aparte a `/api/analytics/sales`, solo con «Comparar»
 * activo) se pinta como línea tenue discontinua; si no hay base previa o su
 * petición falló, no se enseña nada y el resto sigue igual.
 *
 * Puntero y teclado (← →, Inicio, Fin, Esc) recorren los puntos con su detalle;
 * «Ver tabla» despliega la misma serie en tabla accesible.
 */
export function SerieChart({
  data,
  anterior,
  comparar,
  currency,
}: {
  data: SalesBlockDto;
  /** El bloque del periodo anterior, o null si no hay base o falló. */
  anterior: SalesBlockDto | null;
  comparar: boolean;
  currency: string;
}) {
  const opciones = useMemo<{ clave: ClaveSerie; label: string }[]>(() => {
    const pista = data.pedidos ? "Ganado en Pipeline" : "Dinero ganado";
    return [
      ...(data.pedidos
        ? ([
            { clave: "vendido", label: "Vendido" },
            { clave: "cobrado", label: "Cobrado" },
          ] as const)
        : []),
      { clave: "dinero", label: pista },
      { clave: "prospectos", label: "Prospectos" },
      { clave: "tratos", label: "Tratos ganados" },
    ];
  }, [data.pedidos]);
  const [clave, setClave] = useState<ClaveSerie>(() => (data.pedidos ? "vendido" : "dinero"));
  const [idx, setIdx] = useState<number | null>(null);
  const [tabla, setTabla] = useState(false);
  const [ancho, setAncho] = useState(0);
  const caja = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const money = (cents: number) => formatMoneyCents(cents, currency) ?? "—";
  const period = data.period;
  const anioHoy = Number(period.to.slice(0, 4));

  const actual = useMemo(() => {
    if (clave === "vendido") return data.pedidos?.series.map((s) => s.vendidoMinor) ?? [];
    if (clave === "cobrado") return data.pedidos?.series.map((s) => s.cobradoMinor) ?? [];
    if (clave === "dinero") return data.series.map((s) => s.wonCents);
    if (clave === "tratos") return data.series.map((s) => s.won);
    return data.series.map((s) => s.newLeads);
  }, [clave, data]);

  const previa = useMemo(() => {
    if (!comparar || !anterior) return null;
    if ((clave === "vendido" || clave === "cobrado") && !anterior.pedidos) return null;
    if (clave !== "vendido" && clave !== "cobrado" && anterior.empty) return null;
    const vals =
      clave === "vendido"
        ? (anterior.pedidos?.series.map((s) => s.vendidoMinor) ?? [])
        : clave === "cobrado"
          ? (anterior.pedidos?.series.map((s) => s.cobradoMinor) ?? [])
          : clave === "dinero"
            ? anterior.series.map((s) => s.wonCents)
            : clave === "tratos"
              ? anterior.series.map((s) => s.won)
              : anterior.series.map((s) => s.newLeads);
    if (vals.length === 0 || vals.every((v) => v === 0)) return null;
    return vals;
  }, [clave, comparar, anterior]);

  const etiquetas = useMemo(
    () => data.series.map((s) => etiquetaBucket(s.bucket, period.granularity, anioHoy)),
    [data.series, period.granularity, anioHoy]
  );

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setAncho(Math.floor(el.clientWidth));
    medir();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", medir);
      return () => window.removeEventListener("resize", medir);
    }
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = actual.length;
  const esDinero = clave !== "prospectos" && clave !== "tratos";
  const alto = ancho > 0 && ancho < 560 ? 212 : 248;
  const mL = esDinero ? 56 : 34;
  const mR = 14;
  const mT = 12;
  const mB = 26;
  const iw = Math.max(1, ancho - mL - mR);
  const ih = alto - mT - mB;
  const valores = previa ? actual.concat(previa) : actual;
  const maxPos = Math.max(0, ...valores);
  const minNeg = Math.min(0, ...valores);
  const limite = techoBonito(Math.max(1, maxPos, Math.abs(minNeg)));
  const piso = minNeg < 0 ? -limite : 0;
  const tope = limite;
  const rango = tope - piso;
  const X = (i: number) => mL + (n <= 1 ? iw / 2 : (iw * i) / (n - 1));
  const Y = (v: number) => mT + ih - ((v - piso) / rango) * ih;

  const fmt = (v: number) => (esDinero ? money(v) : String(v));
  const suma = actual.reduce((a, b) => a + b, 0);
  const sumaPrevia = previa ? previa.reduce((a, b) => a + b, 0) : null;
  const nombre = opciones.find((o) => o.clave === clave)?.label ?? "";
  const lista = n > 0 ? Array.from({ length: n }, (_, i) => i) : [];
  const linea = lista.map((i) => `${i === 0 ? "M" : "L"}${X(i).toFixed(1)},${Y(actual[i] ?? 0).toFixed(1)}`).join(" ");
  const area = n > 0 ? `${linea} L${X(n - 1).toFixed(1)},${Y(0).toFixed(1)} L${X(0).toFixed(1)},${Y(0).toFixed(1)} Z` : "";
  const lineaPrevia =
    previa && previa.length > 0
      ? previa
          .slice(0, n)
          .map((v, i) => `${i === 0 ? "M" : "L"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`)
          .join(" ")
      : null;
  const marcas = ancho > 0 ? indicesDeMarcas(etiquetas, iw, 10) : [];

  function mostrar(i: number) {
    if (n === 0) return;
    setIdx(Math.max(0, Math.min(n - 1, i)));
  }
  function ocultar() {
    setIdx(null);
  }

  function alMover(e: React.PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg || n === 0) return;
    const r = svg.getBoundingClientRect();
    if (r.width === 0) return;
    const px = ((e.clientX - r.left) / r.width) * ancho;
    const i = Math.round(((px - mL) / iw) * (n - 1));
    mostrar(i);
  }

  function alTeclear(e: React.KeyboardEvent<SVGSVGElement>) {
    if (n === 0) return;
    const actualIdx = idx === null ? n - 1 : idx;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      mostrar(Math.min(n - 1, actualIdx + 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      mostrar(Math.max(0, actualIdx - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      mostrar(0);
    } else if (e.key === "End") {
      e.preventDefault();
      mostrar(n - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      ocultar();
    }
  }

  const punto = idx !== null ? { i: idx, v: actual[idx] ?? 0, prev: previa ? (previa[idx] ?? null) : null } : null;

  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold tracking-tight">Cómo se mueve el negocio</h3>
          <p className="mt-0.5 text-xs text-text-3">
            Cada punto es {period.granularity === "month" ? "un mes" : "un día"} · la suma da{" "}
            <span className="font-medium text-text-2">{fmt(suma)}</span> de {nombre.toLowerCase()}
          </p>
          {data.pedidos && data.pedidos.monedas.length > 1 && (
            <p className="mt-0.5 text-[11.5px] text-text-3">
              Las series de pedidos usan {currency}, la moneda del negocio; las demás monedas
              van aparte en las tarjetas.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Serie de la gráfica"
            className="flex flex-wrap gap-1 rounded-full border border-border-strong bg-subtle p-1"
          >
            {opciones.map((o) => (
              <button
                key={o.clave}
                type="button"
                aria-pressed={clave === o.clave}
                onClick={() => {
                  setClave(o.clave);
                  setIdx(null);
                }}
                className={cn(
                  "h-8 rounded-full px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  clave === o.clave
                    ? "bg-foreground text-background"
                    : "text-text-2 hover:bg-accent hover:text-foreground"
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={tabla}
            aria-controls="tabla-serie"
            onClick={() => setTabla((v) => !v)}
            className="h-9 rounded-full border border-border-strong bg-card px-3 text-xs font-semibold text-text-2 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {tabla ? "Ocultar tabla" : "Ver tabla"}
          </button>
        </div>
      </div>

      <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-brand" aria-hidden />
          {nombre}
        </span>
        {lineaPrevia && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t-2 border-dashed border-text-3"
              aria-hidden
            />
            Periodo anterior
          </span>
        )}
        <span className="ml-auto hidden text-[11.5px] text-text-3 sm:inline">
          Pasa el puntero o usa ← → sobre la gráfica
        </span>
      </div>

      {n === 0 ? (
        <p className="flex h-40 items-center justify-center text-sm text-text-3">
          Sin datos en este periodo.
        </p>
      ) : (
        <div ref={caja} className="relative min-w-0" style={{ height: alto }}>
          {ancho > 0 && (
            <svg
              ref={svgRef}
              role="img"
              tabIndex={0}
              width={ancho}
              height={alto}
              viewBox={`0 0 ${ancho} ${alto}`}
              aria-label={`Gráfica de línea de ${nombre.toLowerCase()} en ${n} ${period.granularity === "month" ? "meses" : "días"}. Usa las flechas izquierda y derecha para recorrer los puntos.`}
              aria-describedby="voz-serie"
              onPointerMove={alMover}
              onPointerLeave={() => {
                if (document.activeElement !== svgRef.current) ocultar();
              }}
              onPointerDown={alMover}
              onKeyDown={alTeclear}
              onFocus={() => {
                if (idx === null) mostrar(n - 1);
              }}
              onBlur={ocultar}
              className="block max-w-full touch-pan-y rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {[0, 1, 2, 3, 4].map((k) => {
                const v = piso + (rango / 4) * k;
                const y = Y(v);
                const esCero = Math.abs(v) < 1e-6;
                return (
                  <g key={k}>
                    <line
                      x1={mL}
                      x2={ancho - mR}
                      y1={y}
                      y2={y}
                      stroke={esCero ? "var(--border-strong)" : "var(--border)"}
                      strokeWidth={1}
                    />
                    <text
                      x={mL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="font-mono" style={{ fontSize: 10.5 }}
                      fill="var(--text-3)"
                    >
                      {ejeCompacto(v, esDinero)}
                    </text>
                  </g>
                );
              })}

              {lineaPrevia && (
                <path
                  d={lineaPrevia}
                  fill="none"
                  stroke="var(--text-3)"
                  strokeWidth={1.6}
                  strokeDasharray="4 4"
                  opacity={0.7}
                />
              )}
              <path d={area} fill="var(--accent)" opacity={0.07} />
              <path
                d={linea}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2.4}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {lista.map((i) => (
                <circle
                  key={i}
                  cx={X(i)}
                  cy={Y(actual[i] ?? 0)}
                  r={2.4}
                  fill="var(--accent)"
                />
              ))}

              {marcas.map((i) => (
                <text
                  key={i}
                  x={X(i)}
                  y={alto - 7}
                  textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
                  className="font-mono" style={{ fontSize: 10.5 }}
                  fill="var(--text-3)"
                >
                  {etiquetas[i]}
                </text>
              ))}

              {punto && (
                <>
                  <line
                    x1={X(punto.i)}
                    x2={X(punto.i)}
                    y1={Math.min(Y(0), Y(punto.v))}
                    y2={Math.max(Y(0), Y(punto.v))}
                    stroke="var(--text-3)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                  {punto.prev !== null && (
                    <circle
                      cx={X(punto.i)}
                      cy={Y(punto.prev)}
                      r={3.2}
                      fill="var(--bg)"
                      stroke="var(--text-3)"
                      strokeWidth={2}
                    />
                  )}
                  <circle
                    cx={X(punto.i)}
                    cy={Y(punto.v)}
                    r={4.5}
                    fill="var(--accent)"
                    stroke="var(--bg)"
                    strokeWidth={2.5}
                  />
                </>
              )}
            </svg>
          )}

          {punto && ancho > 0 && (
            <div
              className="pointer-events-none absolute z-10 min-w-[132px] whitespace-nowrap rounded-lg border border-border-strong bg-popover px-2.5 py-1.5 text-xs shadow-md"
              style={{
                left: Math.max(72, Math.min(ancho - 72, X(punto.i))),
                top: Y(punto.v) + (Y(punto.v) > 90 ? -12 : 16),
                transform: `translate(-50%, ${Y(punto.v) > 90 ? "-100%" : "0"})`,
              }}
              aria-hidden
            >
              <p className="font-mono text-[10.5px] text-text-3">
                {etiquetas[punto.i]}
              </p>
              <p className="text-text-2">
                <strong className="mr-1 text-sm font-bold text-foreground tabular-nums">
                  {fmt(punto.v)}
                </strong>
                {nombre.toLowerCase()}
              </p>
              {punto.prev !== null && (
                <p className="text-text-3">Antes: {fmt(punto.prev)}</p>
              )}
            </div>
          )}

          <span id="voz-serie" className="sr-only" aria-live="polite">
            {punto
              ? `${etiquetas[punto.i]}: ${fmt(punto.v)} ${nombre.toLowerCase()}${
                  punto.prev !== null ? `. Antes: ${fmt(punto.prev)}` : ""
                }.`
              : ""}
          </span>
        </div>
      )}

      <div id="tabla-serie" hidden={!tabla} className="mt-3 border-t border-border pt-2.5">
        <table className="w-full border-collapse text-[13px]">
          <caption className="sr-only">
            Serie de {nombre.toLowerCase()} por {period.granularity === "month" ? "mes" : "día"}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="border-b border-border py-1 pr-2 text-left text-[11.5px] font-medium text-text-3">
                {period.granularity === "month" ? "Mes" : "Día"}
              </th>
              <th scope="col" className="border-b border-border py-1 pl-2 text-right text-[11.5px] font-medium text-text-3">
                {nombre}
              </th>
              {lineaPrevia && (
                <th scope="col" className="border-b border-border py-1 pl-2 text-right text-[11.5px] font-medium text-text-3">
                  Periodo anterior
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {lista.map((i) => (
              <tr key={i}>
                <th scope="row" className="border-b border-border py-1 pr-2 text-left font-medium text-text-2">
                  {etiquetas[i]}
                </th>
                <td className="border-b border-border py-1 pl-2 text-right tabular-nums">{fmt(actual[i] ?? 0)}</td>
                {lineaPrevia && (
                  <td className="border-b border-border py-1 pl-2 text-right tabular-nums">
                    {previa && previa[i] !== undefined ? fmt(previa[i]!) : "—"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="py-1 pr-2 text-left font-semibold">Total</th>
              <td className="py-1 pl-2 text-right font-semibold tabular-nums">{fmt(suma)}</td>
              {lineaPrevia && (
                <td className="py-1 pl-2 text-right font-semibold tabular-nums">
                  {sumaPrevia !== null ? fmt(sumaPrevia) : "—"}
                </td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
