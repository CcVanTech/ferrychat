"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { comparable, type SalesBlockDto } from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import { Variacion } from "./kpis";
import {
  comparacionEnPalabras,
  curvaMonotona,
  ejeCompacto,
  etiquetaBucket,
  indicesDeMarcas,
  lineaRecta,
  rangoCorto,
  techoBonito,
} from "./resultados";

type ClaveSerie = "dinero" | "prospectos" | "tratos" | "vendido" | "cobrado";
type TipoGrafica = "linea" | "area" | "barras";
type Curva = "recta" | "suave";

/**
 * #14 — Una sola gráfica ancha con selector de serie. La serie del periodo
 * anterior (pedida aparte a `/api/analytics/sales`, solo con «Comparar»
 * activo) se pinta como línea tenue discontinua (o barra gris); si no hay base previa o su
 * petición falló, no se enseña nada y el resto sigue igual.
 *
 * Puntero y teclado (← →, Inicio, Fin, Esc) recorren los puntos con su detalle;
 * El botón de opciones elige línea, área o barras, la curva y si se compara.
 * «Ver tabla» despliega la misma serie en tabla accesible.
 */
export function SerieChart({
  data,
  anterior,
  comparar,
  onComparar,
  currency,
}: {
  data: SalesBlockDto;
  /** El bloque del periodo anterior, o null si no hay base o falló. */
  anterior: SalesBlockDto | null;
  comparar: boolean;
  onComparar: (v: boolean) => void;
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
  const [tipo, setTipo] = useState<TipoGrafica>("area");
  const [curva, setCurva] = useState<Curva>("suave");
  const idGradiente = useId();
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
  const esBarras = tipo === "barras";
  const banda = iw / Math.max(1, n);
  const X = (i: number) =>
    esBarras ? mL + banda * (i + 0.5) : mL + (n <= 1 ? iw / 2 : (iw * i) / (n - 1));
  const Y = (v: number) => mT + ih - ((v - piso) / rango) * ih;

  const fmt = (v: number) => (esDinero ? money(v) : String(v));
  const suma = actual.reduce((a, b) => a + b, 0);
  const sumaPrevia = previa ? previa.reduce((a, b) => a + b, 0) : null;
  const nombre = opciones.find((o) => o.clave === clave)?.label ?? "";
  const lista = n > 0 ? Array.from({ length: n }, (_, i) => i) : [];
  const trazar = curva === "suave" ? curvaMonotona : lineaRecta;
  const linea = trazar(lista.map((i) => ({ x: X(i), y: Y(actual[i] ?? 0) })));
  const area = n > 0 ? `${linea} L${X(n - 1).toFixed(1)},${Y(0).toFixed(1)} L${X(0).toFixed(1)},${Y(0).toFixed(1)} Z` : "";
  const lineaPrevia = previa ? trazar(previa.slice(0, n).map((v, i) => ({ x: X(i), y: Y(v) }))) : null;
  const comparacion =
    sumaPrevia !== null
      ? comparacionEnPalabras(comparable(suma, sumaPrevia), { formatoAnterior: fmt })
      : null;
  // Barras: la actual y, a su derecha, la anterior más angosta; centradas en su banda.
  const anchoBarra = Math.max(2, Math.min(previa ? 28 : 40, banda * (previa ? 0.36 : 0.5)));
  const anchoPrevia = previa ? Math.max(1.5, Math.min(20, banda * 0.26)) : 0;
  const huecoBarras = previa ? Math.min(3, banda * 0.06) : 0;
  const inicioBarra = (i: number) => X(i) - (anchoBarra + huecoBarras + anchoPrevia) / 2;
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
    mostrar(esBarras ? Math.floor((px - mL) / banda) : Math.round(((px - mL) / iw) * (n - 1)));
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
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-base font-bold leading-tight tracking-tight sm:text-[17px]">
            Cómo se mueve el negocio
          </h3>
          <p className="mt-0.5 text-[12.5px] font-medium text-text-3">
            {nombre} · {rangoCorto(period.from, period.to)}
          </p>
          {data.pedidos && data.pedidos.monedas.length > 1 && (
            <p className="mt-0.5 text-[11.5px] text-text-3">
              Las series de pedidos usan {currency}, la moneda del negocio; las demás monedas
              van aparte en las tarjetas.
            </p>
          )}
        </div>
        <OpcionesGrafica
          tipo={tipo}
          onTipo={(t) => {
            setTipo(t);
            setIdx(null);
          }}
          curva={curva}
          onCurva={setCurva}
          comparar={comparar}
          onComparar={onComparar}
        />
      </div>

      <div className="mb-3 mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          <p className="whitespace-nowrap text-[23px] font-extrabold leading-[1.1] tracking-[-0.025em] tabular-nums sm:text-[26px]">
            {fmt(suma)}
          </p>
          {comparacion && comparacion.direccion !== "sin" && (
            <Variacion c={comparacion} sufijo="vs. anterior" />
          )}
          {sumaPrevia !== null && (
            <p className="whitespace-nowrap text-xs font-semibold text-text-3 tabular-nums">
              Anterior {fmt(sumaPrevia)}
            </p>
          )}
        </div>
        <div
          role="group"
          aria-label="Serie de la gráfica"
          className="flex flex-wrap gap-1 rounded-[22px] border border-border-strong bg-subtle p-1"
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
                "h-8 rounded-full px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:h-11",
                clave === o.clave
                  ? "bg-foreground text-background"
                  : "text-text-2 hover:bg-accent hover:text-foreground"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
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
              aria-label={`Gráfica de ${tipo === "linea" ? "línea" : tipo === "area" ? "área" : "barras"} de ${nombre.toLowerCase()} en ${n} ${period.granularity === "month" ? "meses" : "días"}. Usa las flechas izquierda y derecha para recorrer los puntos.`}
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
              className="block max-w-full touch-pan-y overflow-visible rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {[0, 1, 2].map((k) => {
                const v = piso + (rango / 2) * k;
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
                      className="font-semibold tabular-nums" style={{ fontSize: 11 }}
                      fill="var(--text-3)"
                    >
                      {ejeCompacto(v, esDinero)}
                    </text>
                  </g>
                );
              })}

              {esBarras ? (
                lista.map((i) => (
                  <g key={i}>
                    <Barra x={inicioBarra(i)} ancho={anchoBarra} y={Y(actual[i] ?? 0)} cero={Y(0)} color="var(--accent-ink)" />
                    {previa && previa[i] !== undefined && (
                      <Barra
                        x={inicioBarra(i) + anchoBarra + huecoBarras}
                        ancho={anchoPrevia}
                        y={Y(previa[i]!)}
                        cero={Y(0)}
                        color="var(--text-3)"
                        opacidad={0.35}
                      />
                    )}
                  </g>
                ))
              ) : (
                <>
                  {tipo === "area" && (
                    <>
                      <defs>
                        <linearGradient id={idGradiente} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="var(--accent-ink)" stopOpacity={0.22} />
                          <stop offset="1" stopColor="var(--accent-ink)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <path d={area} fill={`url(#${idGradiente})`} />
                    </>
                  )}
                  {lineaPrevia && (
                    <path
                      d={lineaPrevia}
                      fill="none"
                      stroke="var(--text-3)"
                      strokeWidth={1.7}
                      strokeDasharray="5 5"
                      strokeLinecap="round"
                      opacity={0.76}
                    />
                  )}
                  <path
                    d={linea}
                    fill="none"
                    stroke="var(--accent-ink)"
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {!punto && (
                    <circle
                      cx={X(n - 1)}
                      cy={Y(actual[n - 1] ?? 0)}
                      r={5}
                      fill="var(--accent-ink)"
                      stroke="var(--bg)"
                      strokeWidth={2}
                    />
                  )}
                </>
              )}

              {marcas.map((i) => (
                <text
                  key={i}
                  x={X(i)}
                  y={alto - 7}
                  textAnchor={esBarras ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
                  className="font-semibold tabular-nums" style={{ fontSize: 11 }}
                  fill="var(--text-3)"
                >
                  {etiquetas[i]}
                </text>
              ))}

              {punto && esBarras && (
                <rect
                  x={mL + banda * punto.i}
                  y={mT}
                  width={banda}
                  height={ih}
                  fill="var(--text-3)"
                  opacity={0.08}
                />
              )}
              {punto && !esBarras && (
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
                    fill="var(--accent-ink)"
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
              <p className="text-[11px] font-semibold text-text-3">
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

      {n > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-semibold text-text-2">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={cn("inline-block bg-brand-ink", esBarras ? "h-2.5 w-[9px] rounded-t-[3px]" : "h-[2.5px] w-4 rounded")}
              aria-hidden
            />
            Actual
          </span>
          {previa && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn("inline-block", esBarras ? "h-2.5 w-[9px] rounded-t-[3px] bg-text-3 opacity-35" : "w-4 border-t-2 border-dashed border-text-3")}
                aria-hidden
              />
              Anterior
            </span>
          )}
          <span className="ml-auto hidden text-[11.5px] font-normal text-text-3 sm:inline">
            Pasa el puntero o usa ← → sobre la gráfica
          </span>
        </div>
      )}

      <SeccionPlegable titulo="Ver tabla" secundaria alRas className="mt-2 border-t border-border pt-1">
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
      </SeccionPlegable>
    </div>
  );
}

/** Una barra desde la línea de cero, hacia arriba o hacia abajo; en cero deja una marca tenue. */
function Barra({
  x,
  ancho,
  y,
  cero,
  color,
  opacidad = 1,
}: {
  x: number;
  ancho: number;
  y: number;
  cero: number;
  color: string;
  opacidad?: number;
}) {
  const alto = Math.abs(cero - y);
  const vacia = alto < 0.5;
  return (
    <rect
      x={x}
      y={vacia ? cero - 2 : Math.min(y, cero)}
      width={ancho}
      height={vacia ? 2 : alto}
      rx={vacia ? 1 : Math.min(4, ancho / 2, alto / 2)}
      fill={color}
      opacity={vacia ? opacidad * 0.35 : opacidad}
    />
  );
}

/** Botón de opciones con su panel no modal: se cierra con Esc o tocando fuera. */
function OpcionesGrafica({
  tipo,
  onTipo,
  curva,
  onCurva,
  comparar,
  onComparar,
}: {
  tipo: TipoGrafica;
  onTipo: (t: TipoGrafica) => void;
  curva: Curva;
  onCurva: (c: Curva) => void;
  comparar: boolean;
  onComparar: (v: boolean) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const idPanel = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setAbierto(false);
      boton.current?.focus();
    };
    const alTocar = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", alTocar);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", alTocar);
    };
  }, [abierto]);

  const chip = "flex-1 justify-center px-2 max-sm:h-11";
  return (
    <div ref={raiz} className="relative shrink-0">
      <Tooltip texto="Opciones de la gráfica" oculto={abierto}>
        {(d) => (
          <button
            ref={boton}
            type="button"
            aria-label="Opciones de la gráfica"
            aria-describedby={d}
            aria-haspopup="dialog"
            aria-expanded={abierto}
            aria-controls={abierto ? idPanel : undefined}
            onClick={() => setAbierto((v) => !v)}
            className={cn(
              "inline-flex h-10 w-10 items-center justify-center rounded-[10px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:h-11 max-sm:w-11",
              abierto
                ? "border-primary bg-brand-tint text-brand-text"
                : "border-border bg-background text-text-2 hover:bg-accent hover:text-foreground"
            )}
          >
            <SlidersHorizontal className="h-[18px] w-[18px]" aria-hidden />
          </button>
        )}
      </Tooltip>
      {abierto && (
        <div
          id={idPanel}
          role="dialog"
          aria-label="Opciones de la gráfica"
          className="absolute right-0 top-full z-30 mt-2 w-[284px] max-w-[calc(100vw-4rem)] space-y-3 rounded-md border border-border-strong bg-popover p-3 shadow-pop"
        >
          <div className="space-y-1.5">
            <p className="kicker" aria-hidden>Tipo de gráfica</p>
            <GrupoChipsFiltro<TipoGrafica>
              etiqueta="Tipo de gráfica"
              className="flex-nowrap gap-1.5"
              chipClassName={chip}
              opciones={[
                { valor: "linea", etiqueta: "Línea" },
                { valor: "area", etiqueta: "Área" },
                { valor: "barras", etiqueta: "Barras" },
              ]}
              valor={tipo}
              onCambio={(v) => v && onTipo(v)}
            />
          </div>
          {tipo !== "barras" && (
            <div className="space-y-1.5">
              <p className="kicker" aria-hidden>Curva</p>
              <GrupoChipsFiltro<Curva>
                etiqueta="Curva"
                className="flex-nowrap gap-1.5"
                chipClassName={chip}
                opciones={[
                  { valor: "recta", etiqueta: "Recta" },
                  { valor: "suave", etiqueta: "Suave" },
                ]}
                valor={curva}
                onCambio={(v) => v && onCurva(v)}
              />
            </div>
          )}
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 border-t border-border pt-2 text-[13px] font-semibold">
            <Switch
              size="sm"
              checked={comparar}
              onCheckedChange={onComparar}
              label="Comparar periodo anterior"
            />
            Comparar periodo anterior
          </label>
        </div>
      )}
    </div>
  );
}
