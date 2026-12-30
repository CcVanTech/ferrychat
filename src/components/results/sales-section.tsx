"use client";

import type { SalesBlockDto } from "@/lib/analytics";
import { formatearFecha } from "@/lib/fechas";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useZonaNegocio } from "@/components/zona-negocio";
import { Funnel } from "./funnel";
import { KpiRow } from "./kpis";
import { SerieChart } from "./serie";
import { VentasSkeleton } from "./skeleton";

/**
 * #14 — Ventas del periodo, en tres piezas:
 * 1) las cuatro cifras (blancas, con una principal y su mini serie),
 * 2) una sola gráfica ancha con selector y el periodo anterior tenue,
 * 3) «Dónde se quedan los prospectos» a todo el ancho (embudo + días + motivos)
 *    y, aparte, «Hoy en el embudo», que no depende del periodo.
 *
 * El periodo anterior es un bloque aparte pedido solo con «Comparar» activo:
 * si falla o no hay base, la gráfica y las cifras siguen sin él.
 */
export function SalesSection({
  data,
  anterior,
  comparar,
  onComparar,
  loading,
  error,
  currency,
  pedidosHabilitados = false,
}: {
  data: SalesBlockDto | null;
  anterior: SalesBlockDto | null;
  comparar: boolean;
  onComparar: (v: boolean) => void;
  loading: boolean;
  error: string | null;
  currency: string;
  /** Con PEDIDOS y permiso: el esqueleto ya no repite la fila principal de pedidos. */
  pedidosHabilitados?: boolean;
}) {
  const zona = useZonaNegocio();
  const money = (c: number | null) => formatMoneyCents(c, currency) ?? "—";

  if (!data) {
    if (error) {
      return (
        <section className="rounded-2xl border border-border-strong bg-card p-4 sm:p-5">
          <h2 id="t-ventas" className="text-[15px] font-bold tracking-tight">
            Ventas y embudo
          </h2>
          <p className="py-6 text-center text-sm text-danger-text" role="status">
            {error}
          </p>
        </section>
      );
    }
    return <VentasSkeleton conPedidos={pedidosHabilitados} />;
  }

  const conPedidos = data.pedidos !== null;

  if (data.empty && !conPedidos) {
    return (
      <section className="rounded-2xl border border-border-strong bg-card p-4 sm:p-5">
        <h2 id="t-ventas" className="text-[15px] font-bold tracking-tight">
          Ventas y embudo
        </h2>
        <p className="py-6 text-center text-sm text-text-3">
          No hay prospectos ni cierres en este periodo. Prueba con un rango más amplio.
        </p>
      </section>
    );
  }

  const { pipeline } = data;
  const ultima = data.funnel[data.funnel.length - 1];

  return (
    <div
      id="ventas"
      aria-busy={loading}
      className={cn("space-y-3 transition-opacity", loading && "opacity-60")}
    >
      {conPedidos ? (
        <section aria-labelledby="t-pipeline" className="space-y-2.5">
          <h2 id="t-pipeline" className="text-[15px] font-bold tracking-tight">
            Pipeline
          </h2>
          <KpiRow data={data} currency={currency} secundario />
        </section>
      ) : (
        <KpiRow data={data} currency={currency} />
      )}

      <section
        aria-labelledby="t-grafica"
        className="rounded-2xl border border-border-strong bg-card p-4 sm:p-5"
      >
        <h2 id="t-grafica" className="sr-only">
          Cómo se mueve el negocio
        </h2>
        <SerieChart data={data} anterior={anterior} comparar={comparar} onComparar={onComparar} currency={currency} />
      </section>

      <section
        aria-labelledby="t-embudo"
        className="rounded-2xl border border-border-strong bg-card p-4 sm:p-5"
      >
        <div className="mb-1">
          <h2 id="t-embudo" className="text-[15px] font-bold tracking-tight">
            Dónde se quedan los prospectos
          </h2>
          {ultima && (
            <p className="mt-0.5 text-xs text-text-3">
              De los {data.funnel[0]?.reached ?? 0} que entraron en el periodo, {ultima.reached}{" "}
              {ultima.reached === 1 ? "llegó" : "llegaron"} a {ultima.name.toLowerCase()}.
            </p>
          )}
        </div>
        <Funnel
          steps={data.funnel}
          timing={data.timing}
          timeToWinDays={data.timeToWinDays}
          lossReasons={data.lossReasons}
        />
      </section>

      <section
        aria-labelledby="t-hoy-embudo"
        className="rounded-2xl border border-border-strong bg-card px-4 py-3 sm:px-5"
      >
        <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-6 sm:gap-y-1">
          <h2 id="t-hoy-embudo" className="text-[15px] font-bold tracking-tight">
            Hoy en el embudo
          </h2>
          <p className="text-[13px] text-text-3">
            Dinero en tratos abiertos{" "}
            <strong className="whitespace-nowrap font-semibold text-foreground tabular-nums">
              {money(pipeline.openCents)}
            </strong>
          </p>
          <p className="text-[13px] text-text-3">
            Tratos sin monto{" "}
            <strong className="font-semibold text-foreground tabular-nums">
              {pipeline.withoutAmount}
            </strong>
            {pipeline.withoutAmount > 0 && (
              <span className="text-text-3"> · no suman al dinero abierto</span>
            )}
          </p>
          <span className="text-[11.5px] text-text-3 sm:ml-auto">
            No depende del periodo: es ahora.
          </span>
        </div>
        {pipeline.otherCurrency > 0 && (
          <p className="mt-2.5 rounded-lg border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
            {pipeline.otherCurrency}{" "}
            {pipeline.otherCurrency === 1 ? "trato" : "tratos"} con monto en otra moneda no{" "}
            {pipeline.otherCurrency === 1 ? "entra" : "entran"} en los totales: mezclar monedas
            daría una suma falsa.
          </p>
        )}
        {data.completeFrom && (
          <p className="mt-2 text-[11.5px] text-text-3">
            Los tiempos usan movimientos registrados desde el{" "}
            {formatearFecha(data.completeFrom, { zona, hoy: new Date() })}. Lo anterior se sembró
            al instalar la bitácora de etapas y no se usa para medir duraciones.
          </p>
        )}
      </section>
    </div>
  );
}
