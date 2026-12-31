"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import type {
  AdsBlockDto,
  BotBlockDto,
  HygieneBlockDto,
  SalesBlockDto,
} from "@/lib/analytics";
import { AdsSection } from "./ads-section";
import { PedidosSection, PulsoSkeleton } from "./pedidos-section";
import { BotSection } from "./bot-section";
import { HygieneSection } from "./hygiene-section";
import { PeriodPicker, defaultRange, type Range } from "./range-picker";
import { SalesSection } from "./sales-section";
import { etiquetaBucket, importeResultados, rangoCorto, resumenHoy } from "./resultados";

type Bloque<T> = { data: T | null; loading: boolean; error: string | null };

const inicial = <T,>(): Bloque<T> => ({ data: null, loading: true, error: null });

/**
 * Pide un bloque y lo deja en su estado. Mientras llega, CONSERVA lo anterior
 * (la sección lo atenúa): vaciar en cada cambio de rango haría saltar la
 * pantalla. Una respuesta que llega tarde, de un rango que ya no es el
 * elegido, se descarta con el `AbortSignal`.
 */
async function cargar<T>(
  url: string,
  set: (update: (prev: Bloque<T>) => Bloque<T>) => void,
  signal: AbortSignal
): Promise<void> {
  set((prev) => ({ ...prev, loading: true, error: null }));
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch {
    if (signal.aborted) return;
    set(() => ({ data: null, loading: false, error: "No se pudo cargar. Revisa tu conexión." }));
    return;
  }
  const body = (await res.json().catch(() => null)) as
    | (T & { error?: { message?: string } })
    | null;
  if (signal.aborted) return;
  if (!res.ok || !body) {
    set(() => ({
      data: null,
      loading: false,
      error: body?.error?.message ?? "No se pudo calcular este bloque.",
    }));
    return;
  }
  set(() => ({ data: body, loading: false, error: null }));
}

/**
 * #14 — Pantalla Resultados.
 *
 * Cada bloque carga por su cuenta (Ventas, Origen, Agente e higiene) para que
 * el más lento no frene a los demás y un bloque roto no tumbe el resto. La
 * primera carga pinta huecos con el alto real de cada bloque.
 *
 * La serie del periodo anterior se pide APARTE a `/api/analytics/sales` con
 * las fechas `previousFrom`/`previousTo` que el bloque de Ventas ya devuelve,
 * y solo con «Comparar periodo anterior» activo (opciones de la gráfica). Si esa petición falla
 * o no hay base, la gráfica y las cifras siguen sin comparación.
 */
export function ResultsClient({
  currency,
  agenda,
  today,
  timezone,
  agente = false,
  pedidos = false,
  bandeja = false,
}: {
  currency: string;
  agenda: boolean;
  /** Hoy en la zona del negocio (`YYYY-MM-DD`), resuelto en el servidor. */
  today: string;
  timezone: string;
  /** 2.2 — El módulo de agente de IA está activado: solo entonces hay bloque del agente. */
  agente?: boolean;
  /** #14 — Con PEDIDOS y permiso para ver pedidos: tarjetas de Vendido/Cobrado. */
  pedidos?: boolean;
  bandeja?: boolean;
}) {
  const [range, setRange] = useState<Range>(() => defaultRange(today));
  const [comparar, setComparar] = useState(!pedidos);
  const [sales, setSales] = useState<Bloque<SalesBlockDto>>(inicial);
  const [ads, setAds] = useState<Bloque<AdsBlockDto>>(inicial);
  const [bot, setBot] = useState<Bloque<BotBlockDto>>(inicial);
  const [hygiene, setHygiene] = useState<Bloque<HygieneBlockDto>>(inicial);
  /** Bloque del periodo anterior para la gráfica; `null` si no hay o falló. */
  const [anterior, setAnterior] = useState<SalesBlockDto | null>(null);
  const [pulso, setPulso] = useState<Pick<SalesBlockDto, "pedidos" | "mensajesSinLeer"> | null>(null);

  useEffect(() => {
    if (sales.data) setPulso({ pedidos: sales.data.pedidos, mensajesSinLeer: sales.data.mensajesSinLeer });
  }, [sales.data]);

  const cambiarRango = useCallback((r: Range) => {
    setRange((prev) => (prev.from === r.from && prev.to === r.to ? prev : r));
  }, []);

  // Bloques del periodo: ventas, origen y (si el módulo está activo) agente.
  useEffect(() => {
    const ctl = new AbortController();
    const q = `from=${range.from}&to=${range.to}`;
    void cargar<SalesBlockDto>(`/api/analytics/sales?${q}`, setSales, ctl.signal);
    void cargar<AdsBlockDto>(`/api/analytics/ads?${q}`, setAds, ctl.signal);
    if (agente) void cargar<BotBlockDto>(`/api/analytics/bot?${q}`, setBot, ctl.signal);
    return () => ctl.abort();
  }, [range, agente]);

  // La higiene describe el AHORA: no depende del rango elegido.
  useEffect(() => {
    const ctl = new AbortController();
    void cargar<HygieneBlockDto>("/api/analytics/hygiene", setHygiene, ctl.signal);
    return () => ctl.abort();
  }, []);

  // Serie anterior: solo con «Comparar» activo y con el bloque de Ventas ya
  // cargado. Su fallo no toca el error de Ventas ni el resto de la pantalla.
  useEffect(() => {
    const periodo = sales.data?.period;
    if (!comparar || !periodo) {
      setAnterior(null);
      return;
    }
    const ctl = new AbortController();
    setAnterior(null);
    void (async () => {
      try {
        const q = `from=${periodo.previousFrom}&to=${periodo.previousTo}`;
        const res = await fetch(`/api/analytics/sales?${q}`, { signal: ctl.signal });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as SalesBlockDto | null;
        // `empty` describe Pipeline: un periodo sin prospectos puede tener
        // pedidos o abonos. La gráfica decide por los datos de cada serie.
        if (!ctl.signal.aborted && body) setAnterior(body);
      } catch {
        // Silencio deliberado: sin base previa la pantalla sigue completa.
      }
    })();
    return () => ctl.abort();
  }, [comparar, sales.data]);

  const anteriorDelRango = anterior?.period.from === sales.data?.period.previousFrom
    && anterior?.period.to === sales.data?.period.previousTo ? anterior : null;

  return (
    <div className="flex h-full flex-col">
      <header className="border-b bg-card px-4 py-3 sm:px-6 sm:py-4">
        <div className="mx-auto w-full max-w-[1180px]">
          <h1 className="text-[19px] font-bold tracking-tight sm:text-[20px]">Resultados</h1>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto" data-resultados-scroller>
        <section className="border-b bg-card px-4 py-3 sm:px-6 sm:py-4" aria-label="Hoy">
          <SeccionPlegable titulo="Hoy" encabezado defaultOpen alRas resumenSoloPlegada className="mx-auto w-full max-w-[1180px]"
            resumen={hygiene.data ? resumenHoy(hygiene.data) : undefined}>
            <div className="space-y-3 pt-1">
              <p className="text-xs text-text-3">Cómo estás ahora, {etiquetaBucket(today, "day", Number(today.slice(0, 4)))}</p>
              {pulso ? <Pulso data={pulso} /> : pedidos || bandeja ? (
                sales.error ? <p role="status" className="text-sm text-danger-text">No se pudieron cargar los pendientes de hoy.</p>
                  : <PulsoSkeleton pedidos={pedidos} bandeja={bandeja} />
              ) : null}
              <HygieneSection data={hygiene.data} loading={hygiene.loading} error={hygiene.error} currency={currency} bandeja={bandeja} />
            </div>
          </SeccionPlegable>
        </section>
        <section aria-labelledby="resultados-periodo">
          <div className="sticky top-0 z-[35] border-b border-border bg-card px-4 py-2 sm:px-6">
            <div className="mx-auto flex w-full max-w-[1180px] flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="flex flex-wrap items-baseline gap-x-2.5">
                <h2 id="resultados-periodo" className="text-lg font-bold tracking-tight">Ventas del periodo</h2>
                <p className="text-xs text-text-3">{rangoCorto(range.from, range.to)}</p>
              </div>
              <PeriodPicker value={range} onChange={cambiarRango} today={today} timezone={timezone} />
            </div>
          </div>
          <div className="mx-auto w-full max-w-[1228px] space-y-4 px-4 py-4 sm:px-6 sm:py-5">
          {pedidos && <PedidosSection data={sales.data} anterior={anteriorDelRango} comparar={comparar} onComparar={setComparar}
            loading={sales.loading} error={sales.error} currency={currency} />}
          <SalesSection
            data={sales.data}
            anterior={anteriorDelRango}
            comparar={comparar}
            onComparar={setComparar}
            loading={sales.loading}
            error={sales.error}
            currency={currency}
            conPedidos={pedidos}
          />

          <AdsSection data={ads.data} loading={ads.loading} error={ads.error} />

          {agente && <BotSection data={bot.data} loading={bot.loading} error={bot.error} agenda={agenda} />}
          </div>
        </section>
      </div>
    </div>
  );
}

function Pulso({ data }: { data: Pick<SalesBlockDto, "pedidos" | "mensajesSinLeer"> }) {
  const { pedidos, mensajesSinLeer } = data;
  if (!pedidos && mensajesSinLeer === null) return null;
  const cobrar = pedidos?.monedas.filter((m) => m.porCobrarMinor > 0) ?? [];
  const monedas = cobrar.length > 0 ? cobrar : pedidos?.monedas.slice(0, 1) ?? [];
  const devolver = pedidos?.monedas.filter((m) => m.porDevolverMinor > 0) ?? [];
  return <>
    <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border-strong bg-border-strong sm:grid-flow-col sm:auto-cols-fr ${pedidos && mensajesSinLeer !== null ? "sm:grid-cols-[1.25fr_1fr_1fr]" : "sm:grid-cols-none"}`}>
      {pedidos && <CeldaHoy titulo="Por cobrar" href="/orders?conSaldo=true" principal={mensajesSinLeer !== null}>
        {monedas.map((m) => <div key={m.currency}>
          <ImporteHoy>{importeResultados(m.porCobrarMinor, m.currency)}</ImporteHoy>
          <p className="text-xs text-text-3">{m.deudores.totalClientes} {m.deudores.totalClientes === 1 ? "cliente con saldo" : "clientes con saldo"}</p>
        </div>)}
        <p className="text-xs text-text-3">{pedidos.pedidosConSaldo} {pedidos.pedidosConSaldo === 1 ? "pedido con saldo" : "pedidos con saldo"}</p>
      </CeldaHoy>}
      {pedidos && <CeldaHoy titulo="Pedidos por entregar" href="/orders">
        <ImporteHoy>{pedidos.pedidosPorEntregar}</ImporteHoy><p className="text-xs text-text-3">Sin entregar todavía</p>
      </CeldaHoy>}
      {mensajesSinLeer !== null && <CeldaHoy titulo="Mensajes sin leer" href="/inbox?vista=no-leidas" principal={!pedidos}>
        <ImporteHoy>{mensajesSinLeer}</ImporteHoy><p className="text-xs text-text-3">En la bandeja</p>
      </CeldaHoy>}
    </div>
    {devolver.length > 0 && <p className="flex flex-wrap gap-x-2 text-xs text-text-2">
      Por devolver <strong>{devolver.map((m) => importeResultados(m.porDevolverMinor, m.currency)).join(" · ")}</strong>
    </p>}
  </>;
}

function ImporteHoy({ children }: { children: ReactNode }) {
  return <strong className="block break-words text-[clamp(1rem,4.8vw,1.7rem)] font-extrabold leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{children}</strong>;
}

function CeldaHoy({ titulo, href, principal, children }: { titulo: string; href: string; principal?: boolean; children: ReactNode }) {
  return <Link href={href} className={`group ${principal ? "col-span-full sm:col-span-1" : ""} flex min-h-11 min-w-0 items-center justify-between gap-1.5 bg-popover p-3 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-4`}>
    <div className="min-w-0 space-y-0.5">
      <p className="text-xs font-semibold text-text-2">{titulo}</p>{children}
    </div>
    <ChevronRight className="size-4 shrink-0 text-text-3 group-hover:text-foreground" aria-hidden />
  </Link>;
}
