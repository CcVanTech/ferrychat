"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { SalesBlockDto } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { Switch } from "@/components/ui/switch";
import { curvaMonotona, etiquetaBucket, importeResultados, indicesDeMarcas, lineaRecta, rangoCorto, techoBonito } from "./resultados";

const OPCIONES = {
  pedidos: "Vendido y cobrado",
  vendido: "Vendido",
  cobrado: "Cobrado",
  dinero: "Dinero ganado",
  prospectos: "Prospectos",
  tratos: "Tratos ganados",
} as const;
type Clave = keyof typeof OPCIONES;
type ClaveSimple = Exclude<Clave, "pedidos">;
type Tipo = "linea" | "area" | "barras";
type Curva = "recta" | "suave";

function valores(data: SalesBlockDto | null, moneda: string, clave: ClaveSimple): number[] {
  if (!data) return [];
  if (clave === "vendido" || clave === "cobrado") {
    return data.pedidos?.seriesPorMoneda[moneda]?.map((p) => clave === "vendido" ? p.vendidoMinor : p.cobradoMinor) ?? [];
  }
  return data.series.map((p) => clave === "dinero" ? p.wonCents : clave === "tratos" ? p.won : p.newLeads);
}

function canales(data: SalesBlockDto, anterior: SalesBlockDto | null, moneda: string, clave: Clave) {
  const claves: ClaveSimple[] = clave === "pedidos" ? ["vendido", "cobrado"] : [clave];
  const actual = claves.map((k) => ({ clave: k, label: OPCIONES[k], previo: false, valores: valores(data, moneda, k) }));
  const previo = claves.map((k) => ({ clave: k, label: `${OPCIONES[k]} anterior`, previo: true, valores: valores(anterior, moneda, k) }))
    .filter((s) => s.valores.some((v) => v !== 0));
  return [...actual, ...previo];
}

export function SerieChart({ data, anterior, comparar, onComparar, currency, soloPedidos = false }: {
  data: SalesBlockDto; anterior: SalesBlockDto | null; comparar: boolean; onComparar: (v: boolean) => void;
  currency: string; soloPedidos?: boolean;
}) {
  const [seleccion, setSeleccion] = useState<Clave | null>(null);
  const [tipo, setTipo] = useState<Tipo>(() => data.pedidos ? "barras" : "area");
  const [curva, setCurva] = useState<Curva>("suave");
  const [indice, setIndice] = useState<number | null>(null);
  const [ancho, setAncho] = useState(0);
  const caja = useRef<HTMLDivElement>(null);
  const id = useId();
  const opciones: Clave[] = [...(data.pedidos ? ["pedidos", "vendido", "cobrado"] as const : []),
    ...(soloPedidos ? [] : ["dinero", "prospectos", "tratos"] as const)];
  const clave = seleccion && opciones.includes(seleccion) ? seleccion : (data.pedidos ? "pedidos" : "dinero");
  const barras = tipo === "barras";
  const esDinero = clave !== "prospectos" && clave !== "tratos";
  const conjunto = canales(data, comparar ? anterior : null, currency, clave);
  const fmt = (v: number) => esDinero ? importeResultados(v, currency) : String(v);
  const { period } = data;
  const mes = period.granularity === "month";
  const etiquetas = data.series.map((s) => etiquetaBucket(s.bucket, period.granularity, Number(period.to.slice(0, 4))));
  const n = etiquetas.length;
  const elegido = indice !== null && indice < n ? indice : null;
  const textoPunto = elegido === null ? "" : `${etiquetas[elegido]}: ${conjunto.map((s) => `${s.label} ${s.valores[elegido] === undefined ? "—" : fmt(s.valores[elegido]!)}`).join("; ")}.`;
  const datos = conjunto.flatMap((s) => s.valores);
  const tope = techoBonito(Math.max(1, ...datos));
  const piso = datos.some((v) => v < 0) ? -techoBonito(Math.max(...datos.map((v) => -v))) : 0;
  const marcasY = [...(piso < 0 ? [piso] : []), 0, Math.round(tope / 2), tope];
  const margen = esDinero ? Math.max(...marcasY.map((v) => fmt(v).length)) * 6.2 + 9 : 35;
  const alto = ancho < 560 ? 220 : 248;
  const interior = Math.max(1, ancho - margen - 12);
  const banda = interior / Math.max(1, n);
  const x = (i: number) => margen + (barras ? (i + 0.5) * banda : (n <= 1 ? interior / 2 : i * interior / (n - 1)));
  const y = (v: number) => 13 + (tope - v) / (tope - piso) * (alto - 40);
  const trazar = curva === "suave" ? curvaMonotona : lineaRecta;
  const anchoBarra = Math.min(22, banda * 0.8 / conjunto.length);
  const titulo = clave === "pedidos" ? `Vendido y cobrado por ${mes ? "mes" : "día"}` : clave === "dinero" || clave === "prospectos" || clave === "tratos" ? "Cómo se mueve el negocio" : `${OPCIONES[clave]} por ${mes ? "mes" : "día"}`;

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setAncho(Math.floor(el.clientWidth));
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  function mover(e: React.PointerEvent<SVGSVGElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - margen;
    const i = barras ? Math.floor(px / banda) : Math.round(px / interior * (n - 1));
    if (n) setIndice(Math.max(0, Math.min(n - 1, i)));
  }

  function teclear(e: React.KeyboardEvent<SVGSVGElement>) {
    const i = elegido ?? n - 1;
    const siguiente = { ArrowRight: Math.min(n - 1, i + 1), ArrowLeft: Math.max(0, i - 1), Home: 0, End: n - 1, Escape: null };
    if (!n || !Object.hasOwn(siguiente, e.key)) return;
    e.preventDefault();
    setIndice(siguiente[e.key as keyof typeof siguiente]);
  }

  return <div className="min-w-0">
    <div className="flex items-start justify-between gap-2">
      <div>
        <h3 className="text-base font-bold tracking-tight">{titulo}</h3>
        <p className="text-xs text-text-3">{clave === "pedidos" ? "Ya descontadas las cancelaciones y devoluciones" : `${OPCIONES[clave]} · ${rangoCorto(period.from, period.to)}`}</p>
      </div>
      <OpcionesGrafica tipo={tipo} onTipo={setTipo} curva={curva} onCurva={setCurva} comparar={comparar} onComparar={onComparar}
        clave={clave} opciones={opciones} onClave={(k) => { setSeleccion(k); setIndice(null); }} />
    </div>
    <div ref={caja} className="relative mt-3 min-w-0">
      {ancho > 0 && n > 0 && datos.some((v) => v !== 0) ? <>
        <svg role="img" tabIndex={0} width={ancho} height={alto}
          aria-label={`Gráfica de ${OPCIONES[clave].toLowerCase()} por ${mes ? "mes" : "día"}. Usa las flechas izquierda y derecha para recorrer los puntos.`}
          onPointerMove={mover} onPointerDown={mover}
          onPointerLeave={(e) => { if (e.currentTarget !== document.activeElement) setIndice(null); }}
          onKeyDown={teclear} onFocus={() => setIndice((i) => i ?? n - 1)} onBlur={() => setIndice(null)}
          className="block max-w-full touch-pan-y rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <defs>
            {["actual", "anterior"].map((p) => <pattern key={p} id={`${id}-${p}`} patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(35)">
              <line x1="0" x2="0" y1="0" y2="4" stroke={p === "actual" ? "var(--success-text)" : "var(--text-3)"} strokeWidth="2" />
            </pattern>)}
          </defs>
          {marcasY.map((v) => <g key={v}>
            <line x1={margen} x2={ancho - 12} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--border-strong)" : "var(--border)"} />
            <text x={margen - 6} y={y(v) + 3} textAnchor="end" fill="var(--text-3)" className="text-[10px] tabular-nums">{fmt(v)}</text>
          </g>)}
          {elegido !== null && (barras
            ? <rect x={margen + elegido * banda} y={13} width={banda} height={alto - 40} fill="var(--text-3)" opacity={0.1} />
            : <line x1={x(elegido)} x2={x(elegido)} y1={13} y2={alto - 27} stroke="var(--text-3)" strokeDasharray="3 3" />)}
          {conjunto.map((s, j) => {
            const rayas = s.clave === "cobrado";
            const color = s.previo ? "var(--text-3)" : rayas ? "var(--success-text)" : "var(--accent-ink)";
            const tinta = rayas ? `url(#${id}-${s.previo ? "anterior" : "actual"})` : color;
            const puntos = s.valores.slice(0, n);
            if (puntos.length === 0) return null;
            if (barras) return <g key={s.label} opacity={s.previo ? 0.45 : 1}>{puntos.map((v, i) => v !== 0 && <rect key={i}
              x={x(i) + (j - conjunto.length / 2) * anchoBarra} width={anchoBarra * 0.89} y={Math.min(y(v), y(0))}
              height={Math.abs(y(v) - y(0))} rx={Math.min(2, anchoBarra * 0.25)} fill={tinta}
              stroke={rayas ? color : undefined} strokeWidth={rayas ? 1 : undefined} />)}</g>;
            const linea = trazar(puntos.map((v, i) => ({ x: x(i), y: y(v) })));
            return <g key={s.label} opacity={s.previo ? 0.65 : 1}>
              {tipo === "area" && !s.previo && <path d={`${linea} L${x(puntos.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={tinta} opacity={0.16} />}
              <path d={linea} fill="none" stroke={color} strokeWidth={s.previo ? 1.5 : 2.2}
                strokeDasharray={s.previo ? (rayas ? "6 3 1 3" : "6 4") : rayas ? "2 2" : undefined} />
              {puntos.length === 1 && <circle cx={x(0)} cy={y(puntos[0]!)} r="3" fill={color} />}
            </g>;
          })}
          {indicesDeMarcas(etiquetas, interior, 10).map((i) => <text key={i} x={x(i)} y={alto - 9} textAnchor={barras ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fill="var(--text-3)" className="text-[10px]">{etiquetas[i]}</text>)}
        </svg>
        {elegido !== null && <p className="pointer-events-none absolute inset-x-0 top-0 mx-auto w-fit max-w-full rounded-lg border bg-popover p-2 text-xs shadow text-text-2" aria-hidden>{textoPunto}</p>}
      </> : <p className="grid h-[220px] place-items-center text-center text-sm text-text-3">
        {esDinero ? "Sin importes netos en esta serie." : "Sin movimientos para esta serie en el periodo."}
      </p>}
      <span className="sr-only" aria-live="polite">{textoPunto}</span>
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-2">
      {conjunto.map((s) => <span key={s.label} className="inline-flex items-center gap-1.5">
        <span className={cn("inline-block h-3 w-3.5 rounded-[3px]", s.clave === "cobrado" ? "border border-success-text [background:repeating-linear-gradient(135deg,transparent_0_2px,var(--success-text)_2px_3px)]" : "bg-brand-ink", s.previo && "opacity-50")} aria-hidden />
        {s.label}{s.clave === "cobrado" && (barras ? " (a rayas)" : " (a trazos)")}
      </span>)}
      <span className="lg:ml-auto text-text-3">Pasa el puntero o usa ← → en la gráfica</span>
    </div>
    <SeccionPlegable titulo="Ver tabla" secundaria alRas className="mt-2 border-t">
      <table className="w-full table-fixed text-right text-xs tabular-nums">
        <caption className="sr-only">{titulo}</caption>
        <thead><tr><th scope="col" className="py-2 text-left">{mes ? "Mes" : "Día"}</th>
          {conjunto.map((s) => <th scope="col" key={s.label} className="break-words py-2 pl-1">{s.label}</th>)}
        </tr></thead>
        <tbody>{etiquetas.map((etiqueta, i) => <tr key={i} className="border-t">
          <th scope="row" className="py-2 text-left font-normal">{etiqueta}</th>
          {conjunto.map((s) => <td key={s.label} className="py-2 pl-1 [overflow-wrap:anywhere]">{s.valores[i] === undefined ? "—" : fmt(s.valores[i]!)}</td>)}
        </tr>)}</tbody>
        <tfoot><tr className="border-t font-semibold"><th scope="row" className="py-2 text-left">Total</th>
          {conjunto.map((s) => <td key={s.label} className="py-2 pl-1 [overflow-wrap:anywhere]">{fmt(s.valores.reduce((suma, v) => suma + v, 0))}</td>)}
        </tr></tfoot>
      </table>
    </SeccionPlegable>
  </div>;
}

function OpcionesGrafica({ tipo, onTipo, curva, onCurva, comparar, onComparar, clave, opciones, onClave }: {
  tipo: Tipo; onTipo: (t: Tipo) => void; curva: Curva; onCurva: (c: Curva) => void;
  comparar: boolean; onComparar: (v: boolean) => void; clave: Clave; opciones: Clave[]; onClave: (k: Clave) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAbierto(false);
      boton.current?.focus();
    };
    const fuera = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("keydown", tecla);
    document.addEventListener("pointerdown", fuera);
    return () => { document.removeEventListener("keydown", tecla); document.removeEventListener("pointerdown", fuera); };
  }, [abierto]);

  return <div ref={raiz} className="relative shrink-0">
    <Button ref={boton} variant="outline" size="icon" className="size-11 rounded-lg" aria-label="Opciones de la gráfica"
      aria-haspopup="dialog" aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto(!abierto)}>
      <SlidersHorizontal className="size-4" aria-hidden />
    </Button>
    <div id={id} hidden={!abierto} role="dialog" aria-label="Opciones de la gráfica"
      className="absolute right-0 top-full z-30 mt-2 w-[284px] max-w-[calc(100vw-5rem)] space-y-3 rounded-xl border bg-popover p-3 shadow-pop">
      <div className="space-y-1.5">
        <p className="kicker">Serie</p>
        <GrupoChipsFiltro<Clave> etiqueta="Serie de la gráfica" chipClassName="min-h-11" valor={clave}
          opciones={opciones.map((k) => ({ valor: k, etiqueta: OPCIONES[k] }))} onCambio={(v) => v && onClave(v)} />
      </div>
      <div className="space-y-1.5">
        <p className="kicker">Tipo de gráfica</p>
        <GrupoChipsFiltro<Tipo> etiqueta="Tipo de gráfica" chipClassName="min-h-11" valor={tipo}
          opciones={[{ valor: "linea", etiqueta: "Línea" }, { valor: "area", etiqueta: "Área" }, { valor: "barras", etiqueta: "Barras" }]} onCambio={(v) => v && onTipo(v)} />
      </div>
      {tipo !== "barras" && <div className="space-y-1.5">
        <p className="kicker">Curva</p>
        <GrupoChipsFiltro<Curva> etiqueta="Curva" chipClassName="min-h-11" valor={curva}
          opciones={[{ valor: "recta", etiqueta: "Recta" }, { valor: "suave", etiqueta: "Suave" }]} onCambio={(v) => v && onCurva(v)} />
      </div>}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 border-t text-xs font-semibold">
        <Switch size="sm" checked={comparar} onCheckedChange={onComparar} label="Comparar periodo anterior" />
        Comparar periodo anterior
      </label>
    </div>
  </div>;
}
