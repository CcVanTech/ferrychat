"use client";

import type {
  FunnelStepDto,
  LossReasonRowDto,
  StageTimingDto,
} from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { formatearDias, mayorCaida } from "./resultados";

/** La única rejilla del embudo de escritorio: encabezado y filas la comparten. */
const REJILLA =
  "grid grid-cols-[minmax(0,1fr)_minmax(150px,1.2fr)_13rem_6rem] items-center gap-x-4";

/**
 * #14 — «Dónde se quedan los prospectos»: una fila por etapa, a todo el ancho.
 *
 * Columnas fijas (Etapa · barra con el número · Pasan a la siguiente · Días
 * aquí): el nombre se trunca con su texto completo accesible, los números no
 * se parten y los días por etapa (`timing`) viven en la misma fila. Solo una
 * fila lleva la marca «Mayor caída» —la tasa más baja con muestra fiable—,
 * con el hueco reservado para que las demás no se muevan. En el teléfono cada
 * etapa se lee en dos líneas: nombre y número; barra, y debajo «77 % pasa ·
 * 0,5 días».
 */
export function Funnel({
  steps,
  timing,
  timeToWinDays,
  lossReasons,
}: {
  steps: FunnelStepDto[];
  timing: StageTimingDto[];
  timeToWinDays: number | null;
  lossReasons: LossReasonRowDto[];
}) {
  if (steps.length === 0 || steps.every((s) => s.reached === 0)) {
    return (
      <p className="py-4 text-sm text-text-3">
        Ningún prospecto de este periodo tiene movimientos registrados todavía.
      </p>
    );
  }

  const max = Math.max(1, ...steps.map((s) => s.reached));
  const caida = mayorCaida(steps);

  const filas = steps.map((step, i) => {
    const t =
      timing.find((x) =>
        step.stageId && x.stageId ? x.stageId === step.stageId : x.name === step.name
      ) ?? null;
    return {
      key: step.stageId ?? `${step.name}-${i}`,
      step,
      i,
      siguiente: steps[i + 1] ?? null,
      esUltima: i === steps.length - 1,
      esCaida: caida === i,
      dias: t?.avgDays ?? null,
      mov: t?.sample ?? 0,
    };
  });

  const hayPerdidas = lossReasons.length > 0;
  const hayCierre = timeToWinDays !== null;
  const totalPerdidos = lossReasons.reduce((a, r) => a + r.count, 0);

  return (
    <div className="min-w-0">
      {/* Escritorio: UNA rejilla para encabezado y filas */}
      <div className="hidden md:block">
        <div className={cn(REJILLA, "border-b border-border pb-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-text-3")}>
          <span>Etapa</span>
          <span>Prospectos</span>
          <span>Pasan a la siguiente</span>
          <span className="text-right">Días aquí</span>
        </div>
        <ol>
          {filas.map((f) => (
            <li key={f.key} className={cn(REJILLA, "border-b border-border py-2.5 last:border-b-0")}>
              <div className="min-w-0">
                <span className="sr-only">{f.step.name}.</span>
                <span
                  aria-hidden
                  title={f.step.name}
                  className="block truncate text-sm font-semibold"
                >
                  {f.step.name}
                </span>
              </div>

              <div className="flex min-w-0 items-center gap-2.5">
                <span className="w-14 shrink-0 whitespace-nowrap text-right text-sm font-semibold tabular-nums">
                  {f.step.reached}
                </span>
                <span
                  className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-subtle"
                  aria-hidden
                >
                  <span
                    className="block h-full rounded-full bg-text-2"
                    style={{ width: `${Math.max(2, (f.step.reached / max) * 100)}%` }}
                  />
                </span>
                <span className="sr-only">
                  {f.step.reached} de {max} prospectos llegaron a {f.step.name}.
                </span>
              </div>

              <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">
                <TasaPaso fila={f} />
                {/* El hueco de la marca está SIEMPRE reservado: las tasas no se mueven. */}
                <span className="inline-flex w-[5.25rem] shrink-0 justify-start">
                  {f.esCaida && (
                    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-warning-soft bg-warning-tint px-1.5 text-[10px] font-semibold leading-4 text-warning-text">
                      Mayor caída
                    </span>
                  )}
                </span>
              </div>

              <div className="text-right">
                {f.dias !== null ? (
                  <>
                    <span className="whitespace-nowrap text-sm font-medium tabular-nums">
                      {formatearDias(f.dias)}
                    </span>
                    <span className="sr-only">
                      {" "}
                      en promedio, {f.mov} movimientos medidos
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-text-3">—</span>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* Teléfono: dos líneas pensadas por etapa */}
      <ol className="md:hidden">
        {filas.map((f) => (
          <li key={f.key} className="border-b border-border py-3 last:border-b-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className="sr-only">{f.step.name}.</span>
              <span
                aria-hidden
                title={f.step.name}
                className="min-w-0 truncate text-sm font-semibold"
              >
                {f.step.name}
              </span>
              <span className="shrink-0 whitespace-nowrap text-base font-bold tabular-nums">
                {f.step.reached}
                <span className="sr-only"> prospectos</span>
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-subtle" aria-hidden>
              <span
                className="block h-full rounded-full bg-text-2"
                style={{ width: `${Math.max(2, (f.step.reached / max) * 100)}%` }}
              />
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] leading-tight text-text-3">
              {f.step.advanceRate && f.step.advanceRate.value !== null ? (
                <span
                  className={cn(
                    "whitespace-nowrap",
                    f.step.advanceRate.reliable ? "text-text-2" : "opacity-70"
                  )}
                >
                  <strong className="font-semibold tabular-nums">
                    {f.step.advanceRate.value} %
                  </strong>{" "}
                  pasa
                  <span className="sr-only">
                    {" "}
                    a {f.siguiente?.name ?? "la siguiente etapa"}, de {f.step.advanceRate.sample}{" "}
                    prospectos{f.step.advanceRate.reliable ? "" : ", muestra chica"}
                  </span>
                </span>
              ) : (
                <span className="whitespace-nowrap">
                  {f.esUltima ? "Última etapa" : "—"}
                </span>
              )}
              {f.dias !== null && (
                <>
                  <span aria-hidden>·</span>
                  <span className="whitespace-nowrap tabular-nums">
                    {formatearDias(f.dias)}
                    <span className="sr-only"> en promedio</span>
                  </span>
                </>
              )}
              {f.esCaida && (
                <span className="inline-flex items-center whitespace-nowrap rounded-full border border-warning-soft bg-warning-tint px-1.5 py-px text-[10px] font-semibold leading-4 text-warning-text">
                  Mayor caída
                </span>
              )}
            </p>
          </li>
        ))}
      </ol>

      {hayPerdidas || hayCierre ? (
        <div className="mt-3 flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-start sm:justify-between sm:gap-x-8">
          {hayPerdidas && (
            <div className="min-w-0 flex-1">
              <p className="mb-1.5 text-[12.5px] font-semibold text-text-2">
                Por qué se perdieron{" "}
                <span className="font-normal text-text-3">· {totalPerdidos} tratos</span>
              </p>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
                {lossReasons.map((r) => (
                  <li key={r.reason} className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className="text-text-2">{r.label}</span>
                    <strong className="font-semibold tabular-nums">{r.count}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {hayCierre && (
            <p className="shrink-0 text-[13px] text-text-2">
              Del primer contacto al cierre:{" "}
              <strong className="font-semibold text-foreground tabular-nums">
                {timeToWinDays} {timeToWinDays === 1 ? "día" : "días"}
              </strong>
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3 border-t border-border pt-3 text-[13px] text-text-3">
          Aún no hay tratos perdidos ni tiempos que medir.
        </p>
      )}
    </div>
  );
}

function TasaPaso({
  fila,
}: {
  fila: {
    step: FunnelStepDto;
    siguiente: FunnelStepDto | null;
    esUltima: boolean;
  };
}) {
  const r = fila.step.advanceRate;
  if (!r || r.value === null) {
    return (
      <span className="whitespace-nowrap text-sm text-text-3">
        —<span className="sr-only">{fila.esUltima ? " última etapa" : " sin tasa"}</span>
      </span>
    );
  }
  return (
    <span
      className={cn(
        "whitespace-nowrap text-sm tabular-nums",
        r.reliable ? "text-foreground" : "text-text-3"
      )}
      aria-label={`${r.value} % pasan a ${fila.siguiente?.name ?? "la siguiente etapa"}: de ${r.sample} prospectos${
        r.reliable ? "" : ", muestra chica"
      }`}
    >
      <strong className="font-semibold">{r.value} %</strong>{" "}
      <span className="text-[11px] font-normal text-text-3">de {r.sample}</span>
    </span>
  );
}
