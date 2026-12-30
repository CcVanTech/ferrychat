"use client";

import { Package, ReceiptText, Undo2, Wallet } from "lucide-react";
import type { PedidosBlockDto, PedidosMonedaDto, PeriodDto } from "@/lib/analytics";
import { esRangoMensual } from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Marco, Variacion } from "./kpis";
import { comparacionEnPalabras, tamanoImporteImportante } from "./resultados";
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
  // Toda la fila comparte el tamaño de la cifra más larga: «$200.00» no puede
  // salir más grande que «$13,560.00».
  const valores = mostrarDevolver
    ? [vendido, cobrado, porCobrar, porDevolver]
    : [vendido, cobrado, porCobrar];
  const claseValor = tamanoImporteImportante(Math.max(...valores.map((v) => v.length)));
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
          "grid gap-2.5 sm:gap-3 xl:gap-3.5",
          cabenDosColumnas ? "grid-cols-2" : "grid-cols-1",
          "sm:grid-cols-2",
          mostrarDevolver ? "xl:grid-cols-4" : "xl:grid-cols-3"
        )}
      >
        <Marco
          label="Vendido"
          icono={Package}
          valor={vendido}
          claseValor={claseValor}
          serie={series?.vendido}
          className="col-span-full sm:col-span-1"
          detalle={
            moneda.canceladoMinor > 0 && (
              <Desglose
                filas={[
                  ["Confirmado", money(moneda.confirmadoMinor)],
                  ["Cancelado", `−${money(moneda.canceladoMinor)}`],
                ]}
              >
                {moneda.canceladoAntesMinor > 0 && (
                  <p className="mt-1 text-[11.5px] leading-snug text-text-3 [text-wrap:balance]">
                    <span className="font-medium text-text-2 tabular-nums">
                      {money(moneda.canceladoAntesMinor)}
                    </span>{" "}
                    {mensual ? "de meses anteriores" : "de antes del periodo"}
                  </p>
                )}
              </Desglose>
            )
          }
          pie={
            <Variacion
              c={comparacionEnPalabras(
                { current: moneda.vendidoMinor, previous: moneda.vendidoAnteriorMinor },
                { formatoAnterior: money }
              )}
            />
          }
        />

        <Marco
          label="Cobrado"
          icono={Wallet}
          valor={cobrado}
          claseValor={claseValor}
          serie={series?.cobrado}
          className="col-span-full sm:col-span-1"
          detalle={
            moneda.devueltoMinor > 0 && (
              <Desglose
                filas={[
                  ["Recibido", money(moneda.recibidoMinor)],
                  ["Devuelto", `−${money(moneda.devueltoMinor)}`],
                ]}
              />
            )
          }
          pie={
            <Variacion
              c={comparacionEnPalabras(
                { current: moneda.cobradoMinor, previous: moneda.cobradoAnteriorMinor },
                { formatoAnterior: money }
              )}
            />
          }
        />

        <Marco
          label="Por cobrar hoy"
          icono={ReceiptText}
          valor={porCobrar}
          claseValor={claseValor}
          className={cn("sm:col-span-1", !cabenDosColumnas && "col-span-full")}
          pie={<SaldoActual />}
        />

        {mostrarDevolver && (
          <Marco
            label="Por devolver hoy"
            icono={Undo2}
            valor={porDevolver}
            claseValor={claseValor}
            className={cn("sm:col-span-1", !cabenDosColumnas && "col-span-full")}
            pie={<SaldoActual />}
          />
        )}
      </div>
    </div>
  );
}

/** Los saldos son de ahora: no tienen periodo anterior ni serie. */
function SaldoActual() {
  return <p className="text-[11.5px] font-semibold text-text-3">Saldo actual</p>;
}

/** Confirmado/Cancelado y Recibido/Devuelto: etiqueta izquierda, importe derecha. */
function Desglose({
  filas,
  children,
}: {
  filas: [string, string][];
  children?: React.ReactNode;
}) {
  return (
    <>
      <dl className="space-y-0.5 text-[11.5px]">
        {filas.map(([etiqueta, importe]) => (
          <div key={etiqueta} className="flex items-baseline justify-between gap-3">
            <dt className="text-text-3">{etiqueta}</dt>
            <dd className="whitespace-nowrap font-medium text-text-2 tabular-nums">{importe}</dd>
          </div>
        ))}
      </dl>
      {children}
    </>
  );
}
