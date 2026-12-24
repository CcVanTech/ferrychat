"use client";

import type { PedidosBlockDto, PedidosMonedaDto, PeriodDto } from "@/lib/analytics";
import { esRangoMensual } from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { PedidosSkeleton } from "./skeleton";

/**
 * #14 — Dinero de Pedidos dentro de Resultados.
 *
 * Convive con los KPI de siempre (Dinero ganado, Tratos ganados, Prospectos
 * nuevos y Tasa de cierre): aquellos miden el embudo de leads; estas tarjetas
 * miden pedidos y cobros reales, que no siempre coinciden con los leads.
 *
 * Cada moneda va en su propio grupo: nunca se suma una moneda con otra.
 * Las devoluciones bajan Cobrado, nunca Vendido; un Vendido negativo se muestra
 * tal cual (con su signo) porque significa que en el periodo se canceló más de
 * lo que se vendió.
 */
export function PedidosSection({
  data,
  period,
  loading,
  error,
  currency,
}: {
  data: PedidosBlockDto | null;
  period: PeriodDto | null;
  loading: boolean;
  error: string | null;
  currency: string;
}) {
  if (!data) {
    if (error || !loading) return null;
    return <PedidosSkeleton />;
  }

  const mensual = period ? esRangoMensual(period) : false;
  const variasMonedas = data.monedas.length > 1;

  return (
    <section
      id="pedidos-cobros"
      aria-labelledby="t-pedidos"
      aria-busy={loading}
      className={cn(
        "rounded-2xl border border-border-strong bg-card p-4 transition-opacity sm:p-5",
        loading && "opacity-60"
      )}
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="t-pedidos" className="text-[15px] font-bold tracking-tight">
          Pedidos y cobros
        </h2>
        <p className="text-[11.5px] text-text-3">
          Calculado desde Pedidos · por moneda, sin mezclarlas
        </p>
      </div>

      <div className="space-y-4">
        {data.monedas.map((moneda) => (
          <MonedaBloque
            key={moneda.currency}
            moneda={moneda}
            mostrarMoneda={variasMonedas}
            monedaDelNegocio={moneda.currency === currency}
            mensual={mensual}
          />
        ))}
      </div>

      {data.canceladosSinEvento > 0 && (
        <p className="mt-3 rounded-lg border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
          {data.canceladosSinEvento === 1
            ? "1 pedido cancelado no tiene evento de cancelación: no cuenta como venta ni como cancelación."
            : `${data.canceladosSinEvento} pedidos cancelados no tienen evento de cancelación: no cuentan como venta ni como cancelación.`}
        </p>
      )}
    </section>
  );
}

function MonedaBloque({
  moneda,
  mostrarMoneda,
  monedaDelNegocio,
  mensual,
}: {
  moneda: PedidosMonedaDto;
  mostrarMoneda: boolean;
  monedaDelNegocio: boolean;
  mensual: boolean;
}) {
  const money = (cents: number) => formatMoneyCents(cents, moneda.currency) ?? "—";
  const mostrarDevolver = moneda.porDevolverMinor > 0;

  return (
    <div>
      {mostrarMoneda && (
        <p className="mb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-text-3">
          {moneda.currency}
          {monedaDelNegocio ? " · moneda del negocio" : ""}
        </p>
      )}
      <div
        className={cn(
          "grid grid-cols-1 gap-2.5 sm:grid-cols-2",
          mostrarDevolver
            ? "xl:grid-cols-4"
            : "xl:grid-cols-3"
        )}
      >
        <Tarjeta
          label="Vendido"
          valor={money(moneda.vendidoMinor)}
          negativo={moneda.vendidoMinor < 0}
        >
          {moneda.canceladoMinor > 0 && (
            <>
              <p className="mt-2 text-[11.5px] text-text-3">
                Confirmado{" "}
                <span className="font-medium text-text-2 tabular-nums">
                  {money(moneda.confirmadoMinor)}
                </span>{" "}
                · Cancelado{" "}
                <span className="font-medium text-text-2 tabular-nums">
                  {money(moneda.canceladoMinor)}
                </span>
              </p>
              {moneda.canceladoAntesMinor > 0 && (
                <p className="mt-0.5 text-[11.5px] text-text-3">
                  <span className="font-medium text-text-2 tabular-nums">
                    {money(moneda.canceladoAntesMinor)}
                  </span>{" "}
                  {mensual ? "de meses anteriores" : "de antes del periodo"}
                </p>
              )}
            </>
          )}
        </Tarjeta>

        <Tarjeta label="Cobrado" valor={money(moneda.cobradoMinor)} negativo={moneda.cobradoMinor < 0}>
          {moneda.devueltoMinor > 0 && (
            <p className="mt-2 text-[11.5px] text-text-3">
              Recibido{" "}
              <span className="font-medium text-text-2 tabular-nums">
                {money(moneda.recibidoMinor)}
              </span>{" "}
              · Devuelto{" "}
              <span className="font-medium text-text-2 tabular-nums">
                {money(moneda.devueltoMinor)}
              </span>
            </p>
          )}
        </Tarjeta>

        <Tarjeta label="Por cobrar hoy" valor={money(moneda.porCobrarMinor)} />

        {mostrarDevolver && (
          <Tarjeta label="Por devolver hoy" valor={money(moneda.porDevolverMinor)} />
        )}
      </div>
    </div>
  );
}

function Tarjeta({
  label,
  valor,
  negativo = false,
  children,
}: {
  label: string;
  valor: string;
  negativo?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <article className="flex h-full min-w-0 flex-col rounded-xl border border-border-strong bg-card px-3.5 py-3">
      <p className="text-xs font-semibold text-text-2">{label}</p>
      <p
        className={cn(
          "mt-1.5 whitespace-nowrap font-bold leading-none tracking-tight tabular-nums",
          valor.length <= 11 ? "text-[24px]" : "text-[20px]",
          negativo && "text-danger-text"
        )}
      >
        {valor}
      </p>
      {children}
    </article>
  );
}
