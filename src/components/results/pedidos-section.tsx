"use client";

import type { PedidosBlockDto, PedidosMonedaDto, PeriodDto } from "@/lib/analytics";
import { esRangoMensual } from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ComparacionLinea, Marco, TrazoLateral } from "./kpis";
import { comparacionEnPalabras } from "./resultados";
import { PedidosSkeleton } from "./skeleton";

/**
 * #14 — Dinero de Pedidos, la fila principal de Resultados.
 *
 * Sin caja exterior: son tarjetas con el mismo marco que los KPI. Debajo va
 * «Pipeline» (los KPI de leads) más discreto. Cada moneda va en su propio
 * grupo: nunca se suma una moneda con otra, y solo se identifica cuando hay
 * más de una. Las devoluciones bajan Cobrado, nunca Vendido.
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
      className={cn("space-y-3 transition-opacity", loading && "opacity-60")}
    >
      <h2 id="t-pedidos" className="sr-only">
        Pedidos y cobros
      </h2>

      <div className="space-y-4">
        {data.monedas.map((moneda) => (
          <MonedaBloque
            key={moneda.currency}
            moneda={moneda}
            mostrarMoneda={variasMonedas}
            monedaDelNegocio={moneda.currency === currency}
            mensual={mensual}
            series={
              moneda.currency === currency
                ? {
                    vendido: data.series.map((s) => s.vendidoMinor),
                    cobrado: data.series.map((s) => s.cobradoMinor),
                  }
                : null
            }
          />
        ))}
      </div>

      {data.canceladosSinEvento > 0 && (
        <p className="rounded-lg border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
          {data.canceladosSinEvento === 1
            ? "1 pedido cancelado no tiene fecha de cancelación. No se cuenta en Vendido."
            : `${data.canceladosSinEvento} pedidos cancelados no tienen fecha de cancelación. No se cuentan en Vendido.`}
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
  series,
}: {
  moneda: PedidosMonedaDto;
  mostrarMoneda: boolean;
  monedaDelNegocio: boolean;
  mensual: boolean;
  series: { vendido: number[]; cobrado: number[] } | null;
}) {
  const money = (cents: number) => formatMoneyCents(cents, moneda.currency) ?? "—";
  const mostrarDevolver = moneda.porDevolverMinor > 0;
  const vendido = money(moneda.vendidoMinor);
  const cobrado = money(moneda.cobradoMinor);
  const porCobrar = money(moneda.porCobrarMinor);
  const porDevolver = money(moneda.porDevolverMinor);
  // En móvil, Por cobrar y Por devolver van en dos columnas solo si los
  // importes caben sin recortarse; si no, se apilan.
  const cabenDosColumnas = Math.max(porCobrar.length, porDevolver.length) <= 11;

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
          "grid gap-2.5",
          cabenDosColumnas ? "grid-cols-2" : "grid-cols-1",
          "sm:grid-cols-2",
          mostrarDevolver ? "xl:grid-cols-4" : "xl:grid-cols-3"
        )}
      >
        <Marco
          label="Vendido"
          valor={vendido}
          lateral={series ? <TrazoLateral serie={series.vendido} valor={vendido} /> : null}
          className="col-span-full sm:col-span-1"
        >
          <ComparacionLinea
            c={comparacionEnPalabras(
              { current: moneda.vendidoMinor, previous: moneda.vendidoAnteriorMinor },
              { formatoAnterior: (v) => money(v) }
            )}
          />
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
        </Marco>

        <Marco
          label="Cobrado"
          valor={cobrado}
          lateral={series ? <TrazoLateral serie={series.cobrado} valor={cobrado} /> : null}
          className="col-span-full sm:col-span-1"
        >
          <ComparacionLinea
            c={comparacionEnPalabras(
              { current: moneda.cobradoMinor, previous: moneda.cobradoAnteriorMinor },
              { formatoAnterior: (v) => money(v) }
            )}
          />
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
        </Marco>

        <Marco
          label="Por cobrar hoy"
          valor={porCobrar}
          className={cn("sm:col-span-1", !cabenDosColumnas && "col-span-full")}
        />

        {mostrarDevolver && (
          <Marco
            label="Por devolver hoy"
            valor={porDevolver}
            className={cn("sm:col-span-1", !cabenDosColumnas && "col-span-full")}
          />
        )}
      </div>
    </div>
  );
}
