"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, History, SearchX } from "lucide-react";
import { BarraListado } from "@/components/lista/barra-listado";
import { CajonDetalle } from "@/components/lista/cajon-detalle";
import { FiltroFechaSelector } from "@/components/lista/filtro-fecha";
import { CLASE_FILA, CLASE_FILA_ABIERTA } from "@/components/settings/filas";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useZonaNegocio } from "@/components/zona-negocio";
import { claveGrupo, ETIQUETA_AREA, type AreaActividad, type EventoNegocio, type PaginaActividad } from "@/lib/actividad";
import { formatearFecha, formatearFechaYHora, formatearHora } from "@/lib/fechas";
import type { FiltroFecha } from "@/lib/filtro-fechas";
import { cn } from "@/lib/utils";

/**
 * 124 — Línea de tiempo de la actividad. La usan Ajustes → Actividad y la
 * pestaña de Equipo (con el área fijada). Los filtros viven en la URL.
 */

type Filtros = { q: string; persona: string; area: string; importantes: boolean; fecha: FiltroFecha };
const SIN_FILTROS: Filtros = { q: "", persona: "", area: "", importantes: false, fecha: { tipo: "todas" } };
const PARAMETROS = ["q", "persona", "area", "periodo", "desde", "hasta", "importantes"] as const;

function aParametros(f: Filtros): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.persona) p.set("persona", f.persona);
  if (f.area) p.set("area", f.area);
  if (f.fecha.tipo !== "todas") p.set("periodo", f.fecha.tipo);
  if (f.fecha.desde) p.set("desde", f.fecha.desde);
  if (f.fecha.hasta) p.set("hasta", f.fecha.hasta);
  if (f.importantes) p.set("importantes", "1");
  return p;
}

function deLaUrl(): Filtros {
  const p = new URLSearchParams(window.location.search);
  return {
    q: p.get("q") ?? "",
    persona: p.get("persona") ?? "",
    area: p.get("area") ?? "",
    importantes: p.get("importantes") === "1",
    fecha: {
      tipo: (p.get("periodo") ?? "todas") as FiltroFecha["tipo"],
      desde: p.get("desde") ?? undefined,
      hasta: p.get("hasta") ?? undefined,
    },
  };
}

/** Por día, y dentro de él los rechazos de una persona o las repeticiones seguidas. */
function agrupar(eventos: EventoNegocio[], diaDe: (e: EventoNegocio) => string) {
  const dias: { dia: string; grupos: EventoNegocio[][] }[] = [];
  for (const e of eventos) {
    const dia = diaDe(e);
    let actual = dias.at(-1);
    if (actual?.dia !== dia) dias.push((actual = { dia, grupos: [] }));
    const grupo = actual.grupos.at(-1);
    if (grupo && claveGrupo(grupo[0]!, dia) === claveGrupo(e, dia)) grupo.push(e);
    else actual.grupos.push([e]);
  }
  return dias;
}

/** Dentro de un grupo de rechazos, cada permiso una vez, con sus veces. */
function porPermiso(grupo: EventoNegocio[]) {
  const filas = new Map<string, EventoNegocio[]>();
  for (const e of grupo) filas.set(e.permiso ?? e.frase, [...(filas.get(e.permiso ?? e.frase) ?? []), e]);
  return [...filas.values()];
}

/** El rojo acompaña a la palabra: el rechazo se entiende sin el color. */
function Frase({ e }: { e: EventoNegocio }) {
  const partes = e.frase.split(e.quien);
  return (
    <>
      {partes.map((texto, i) => (
        <Fragment key={i}>
          {i > 0 && <strong className="font-semibold">{e.quien}</strong>}
          {e.rechazado && texto.startsWith("Se rechazó")
            ? <>Se <span className="text-destructive">rechazó</span>{texto.slice("Se rechazó".length)}</>
            : texto}
        </Fragment>
      ))}
    </>
  );
}

const CLASE_HORA = "w-11 shrink-0 font-mono text-xs leading-5 text-muted-foreground";

export function LineaActividad({ areaFija, recargar }: { areaFija?: AreaActividad; recargar?: unknown }) {
  const zona = useZonaNegocio();
  const [filtros, setFiltros] = useState<Filtros | null>(null);
  const [datos, setDatos] = useState<PaginaActividad | null>(null);
  const [cargando, setCargando] = useState(true);
  const [fallida, setFallida] = useState<{ cursor: string | null } | null>(null);
  const [desplegados, setDesplegados] = useState<ReadonlySet<string>>(new Set());
  const [detalle, setDetalle] = useState<EventoNegocio | null>(null);
  const [abierto, setAbierto] = useState(false);
  const retorno = useRef<HTMLElement | null>(null);
  const turno = useRef(0);

  useEffect(() => setFiltros(deLaUrl()), []);

  const cargar = useCallback(async (f: Filtros, cursor: string | null) => {
    const mio = ++turno.current;
    setCargando(true);
    setFallida(null);
    const p = aParametros(f);
    if (areaFija) p.set("area", areaFija);
    if (cursor) p.set("cursor", cursor);
    const res = await fetch(`/api/settings/activity?${p}`, { cache: "no-store" }).catch(() => null);
    const pagina = res?.ok ? ((await res.json().catch(() => null)) as PaginaActividad | null) : null;
    if (mio !== turno.current) return;
    setCargando(false);
    if (!pagina) return setFallida({ cursor });
    setDatos((antes) =>
      cursor && antes ? { ...antes, siguiente: pagina.siguiente, eventos: [...antes.eventos, ...pagina.eventos] } : pagina
    );
  }, [areaFija]);

  useEffect(() => {
    if (!filtros) return;
    const url = new URL(window.location.href);
    for (const k of PARAMETROS) url.searchParams.delete(k);
    aParametros(filtros).forEach((v, k) => url.searchParams.set(k, v));
    window.history.replaceState(window.history.state, "", url);
    setDatos((antes) => antes && { ...antes, eventos: [], siguiente: null });
    setDesplegados(new Set());
    setAbierto(false);
    void cargar(filtros, null);
  }, [filtros, cargar, recargar]);

  const f = filtros ?? SIN_FILTROS;
  const cambiar = (cambio: Partial<Filtros>) => setFiltros({ ...f, ...cambio });
  const filtrando = aParametros(f).size > 0;
  const eventos = datos?.eventos ?? [];
  const diaDe = (e: EventoNegocio) => formatearFecha(e.hora, { zona, relativa: "hoy-ayer" });

  const fila = (e: EventoNegocio, sangria = false, veces = 1) => (
    <li key={e.id}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-current={abierto && detalle?.id === e.id ? "true" : undefined}
        className={cn(CLASE_FILA, "!min-h-11 !items-start", sangria && "pl-10", abierto && detalle?.id === e.id && CLASE_FILA_ABIERTA)}
        onClick={(ev) => {
          retorno.current = ev.currentTarget;
          setDetalle(e);
          setAbierto(true);
        }}
      >
        <time dateTime={e.hora} className={CLASE_HORA}>{formatearHora(e.hora, { zona })}</time>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm">
            {sangria && e.rechazado ? `«${e.permiso}»` : <Frase e={e} />}
            {veces > 1 && <span className="whitespace-nowrap text-muted-foreground"> · {veces} veces</span>}
          </span>
          {(e.antes || e.despues) && (
            <span className="block break-words text-xs text-muted-foreground">{[e.antes, e.despues].filter(Boolean).join(" → ")}</span>
          )}
        </span>
        {!areaFija && !sangria && <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">{ETIQUETA_AREA[e.area]}</span>}
      </button>
    </li>
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3">
      <h4 className="text-base font-bold tracking-tight">{areaFija ? "Actividad del equipo" : "Actividad"}</h4>
      <BarraListado
        placeholder="Buscar persona u objeto"
        valor={f.q}
        onCambio={(q) => { if (q !== f.q) cambiar({ q }); }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Persona" size="sm" className="w-56 max-w-full [&>select]:truncate [&>select]:max-sm:min-h-11" value={f.persona} onChange={(e) => cambiar({ persona: e.target.value })}>
          <option value="">Todas las personas</option>
          {datos?.personas?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </Select>
        {!areaFija && (
          <Select aria-label="Área" size="sm" className="max-w-full [&>select]:max-sm:min-h-11" value={f.area} onChange={(e) => cambiar({ area: e.target.value })}>
            <option value="">Todas las áreas</option>
            {datos?.areas?.map((a) => <option key={a} value={a}>{ETIQUETA_AREA[a]}</option>)}
          </Select>
        )}
        <div className="min-w-0 max-sm:[&_select]:min-h-11">
          <FiltroFechaSelector valor={f.fecha} onCambio={(fecha) => cambiar({ fecha })} />
        </div>
        <Button size="sm" variant={f.importantes ? "default" : "outline"} aria-pressed={f.importantes} onClick={() => cambiar({ importantes: !f.importantes })}>
          Solo importantes
        </Button>
        {filtrando && <Button size="sm" variant="ghost" onClick={() => setFiltros(SIN_FILTROS)}>Limpiar</Button>}
      </div>

      {agrupar(eventos, diaDe).map(({ dia, grupos }) => (
        <section key={dia} className="space-y-1.5">
          <h5 className="kicker">{dia}</h5>
          <ul className="divide-y rounded-lg border" aria-label={`Actividad · ${dia}`}>
            {grupos.map((g) => {
              const primero = g[0]!;
              if (g.length === 1) return fila(primero);
              const ver = desplegados.has(primero.id);
              return (
                <li key={primero.id}>
                  <button
                    type="button"
                    aria-expanded={ver}
                    className={cn(CLASE_FILA, "!min-h-11 !items-start")}
                    onClick={() => {
                      const nuevo = new Set(desplegados);
                      if (!nuevo.delete(primero.id)) nuevo.add(primero.id);
                      setDesplegados(nuevo);
                    }}
                  >
                    <span className={CLASE_HORA}>{formatearHora(primero.hora, { zona })}</span>
                    <span className="min-w-0 flex-1 break-words text-sm">
                      {primero.rechazado ? (
                        <>
                          {g.length} intentos <span className="text-destructive">rechazados</span> de{" "}
                          <strong className="font-semibold">{primero.quien}</strong>
                        </>
                      ) : (
                        <>
                          <Frase e={primero} /> <span className="whitespace-nowrap text-muted-foreground">· {g.length} veces</span>
                        </>
                      )}
                    </span>
                    <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-text-3", ver && "rotate-180")} />
                  </button>
                  {ver && (
                    <ul className="divide-y border-t">
                      {primero.rechazado ? porPermiso(g).map((v) => fila(v[0]!, true, v.length)) : g.map((e) => fila(e, true))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {cargando && (
        <div role="status" className="space-y-2">
          <span className="sr-only">Cargando actividad…</span>
          {eventos.length === 0 && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
        </div>
      )}
      {fallida && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          No se pudo cargar la actividad.
          <Button size="sm" variant="outline" onClick={() => void cargar(f, fallida.cursor)}>Reintentar</Button>
        </div>
      )}
      {!cargando && !fallida && datos && eventos.length === 0 && (
        filtrando ? (
          <EmptyState icon={SearchX} title="Sin resultados" description="Ninguna actividad coincide con los filtros." />
        ) : (
          <EmptyState icon={History} title="Todavía no hay actividad" description="Aquí verás los cambios que haga tu equipo." />
        )
      )}
      {datos?.siguiente && !fallida && (
        <Button size="sm" variant="outline" disabled={cargando} onClick={() => void cargar(f, datos.siguiente)}>Ver más</Button>
      )}

      <CajonDetalle
        abierto={abierto}
        kicker={detalle ? ETIQUETA_AREA[detalle.area] : ""}
        titulo={detalle?.titulo ?? "Detalle"}
        onCerrar={() => setAbierto(false)}
        retorno={retorno}
      >
        {detalle && (
          <div className="space-y-3 text-sm">
            <p className="break-words"><Frase e={detalle} /></p>
            <dl className="space-y-2">
              <div><dt className="text-xs text-muted-foreground">Cuándo</dt><dd>{formatearFechaYHora(detalle.hora, { zona })}</dd></div>
              {detalle.antes && <div><dt className="text-xs text-muted-foreground">Antes</dt><dd className="break-words">{detalle.antes}</dd></div>}
              {detalle.despues && <div><dt className="text-xs text-muted-foreground">Después</dt><dd className="break-words">{detalle.despues}</dd></div>}
            </dl>
            {detalle.rechazado && <p>No cambió nada.</p>}
            {detalle.enlace && (
              <Link href={detalle.enlace.href} className={buttonVariants({ size: "sm", variant: "outline" })}>{detalle.enlace.etiqueta}</Link>
            )}
          </div>
        )}
      </CajonDetalle>
    </div>
  );
}
