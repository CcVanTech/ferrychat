"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AdsBlockDto,
  BotBlockDto,
  HygieneBlockDto,
  SalesBlockDto,
} from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { AdsSection } from "./ads-section";
import { PedidosSection } from "./pedidos-section";
import { BotSection } from "./bot-section";
import { HygieneSection } from "./hygiene-section";
import { PeriodPicker, defaultRange, type Range } from "./range-picker";
import { SalesSection } from "./sales-section";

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
 * y solo con «Comparar con el periodo anterior» activo. Si esa petición falla
 * o no hay base, la gráfica y las cifras siguen sin comparación.
 */
export function ResultsClient({
  currency,
  agenda,
  today,
  timezone,
  agente = false,
  pedidos = false,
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
}) {
  const [range, setRange] = useState<Range>(() => defaultRange(today));
  const [comparar, setComparar] = useState(true);
  const [sales, setSales] = useState<Bloque<SalesBlockDto>>(inicial);
  const [ads, setAds] = useState<Bloque<AdsBlockDto>>(inicial);
  const [bot, setBot] = useState<Bloque<BotBlockDto>>(inicial);
  const [hygiene, setHygiene] = useState<Bloque<HygieneBlockDto>>(inicial);
  /** Bloque del periodo anterior para la gráfica; `null` si no hay o falló. */
  const [anterior, setAnterior] = useState<SalesBlockDto | null>(null);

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
        if (!ctl.signal.aborted && body && !body.empty) setAnterior(body);
      } catch {
        // Silencio deliberado: sin base previa la pantalla sigue completa.
      }
    })();
    return () => ctl.abort();
  }, [comparar, sales.data]);

  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-4 py-3 sm:px-6 sm:py-4">
        <div className="mx-auto flex w-full max-w-[1180px] flex-wrap items-center justify-between gap-2.5">
          <h1 className="text-[19px] font-bold tracking-tight sm:text-[20px]">Resultados</h1>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-2">
            <PeriodPicker
              value={range}
              onChange={cambiarRango}
              today={today}
              timezone={timezone}
            />
            <label className="inline-flex min-h-10 cursor-pointer select-none items-center gap-2 text-[13px] font-medium text-text-2">
              <input
                type="checkbox"
                checked={comparar}
                onChange={(e) => setComparar(e.target.checked)}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background",
                  comparar
                    ? "border-transparent bg-foreground"
                    : "border-border-strong bg-subtle"
                )}
              >
                <span
                  className={cn(
                    "absolute left-0.5 h-3.5 w-3.5 rounded-full border border-border-strong bg-card transition-transform",
                    comparar && "translate-x-4 border-transparent bg-background"
                  )}
                />
              </span>
              <span>Comparar con el periodo anterior</span>
            </label>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1180px] space-y-3 p-4 sm:p-6">
          <HygieneSection
            data={hygiene.data}
            loading={hygiene.loading}
            error={hygiene.error}
            currency={currency}
          />

          {pedidos && (
            <PedidosSection
              data={sales.data?.pedidos ?? null}
              period={sales.data?.period ?? null}
              loading={sales.loading}
              error={sales.error}
              currency={currency}
            />
          )}

          <SalesSection
            data={sales.data}
            anterior={anterior}
            comparar={comparar}
            loading={sales.loading}
            error={sales.error}
            currency={currency}
            pedidosHabilitados={pedidos}
          />

          <AdsSection data={ads.data} loading={ads.loading} error={ads.error} />

          {agente && <BotSection data={bot.data} loading={bot.loading} error={bot.error} agenda={agenda} />}
        </div>
      </div>
    </div>
  );
}
