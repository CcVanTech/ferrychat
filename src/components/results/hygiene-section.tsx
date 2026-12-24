"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronDown } from "lucide-react";
import type { HygieneBlockDto } from "@/lib/analytics";
import { formatearFecha } from "@/lib/fechas";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useZonaNegocio } from "@/components/zona-negocio";
import { HoySkeleton } from "./skeleton";

/**
 * #14 — «Para atender hoy»: lo primero de la pantalla.
 *
 * Como mucho tres avisos accionables, cada uno con su número y la lista de
 * personas desplegable (enlace real a `/inbox?contact=…`). Solo «clientes en
 * silencio» lleva dinero en riesgo: es el único dato que la API da
 * (`silentAmountCents`). Los mensajes fallidos no traen conversación ni
 * contacto, así que no inventan enlace ni «Reintentar envío». Sin pendientes,
 * una sola línea verde y delgada.
 */
export function HygieneSection({
  data,
  loading,
  error,
  currency,
}: {
  data: HygieneBlockDto | null;
  loading: boolean;
  error: string | null;
  currency: string;
}) {
  const zona = useZonaNegocio();
  const [abierto, setAbierto] = useState<string | null>(null);

  if (!data) {
    if (error) {
      return (
        <p className="py-2 text-sm text-danger-text" role="status">
          {error}
        </p>
      );
    }
    return <HoySkeleton />;
  }

  const money = (cents: number) => formatMoneyCents(cents, currency) ?? "—";
  const totalFallidos = data.failedMessages.reduce((a, m) => a + m.count, 0);

  const avisos = [
    data.closingWindows.length > 0
      ? {
          key: "ventanas",
          num: data.closingWindows.length,
          titulo:
            data.closingWindows.length === 1
              ? "ventana por cerrarse"
              : "ventanas por cerrarse",
          detalle:
            data.closingWindows.length === 1
              ? `${data.closingWindows[0]!.name} espera respuesta; su ventana de 24 h se cierra pronto.`
              : `La más próxima es la de ${data.closingWindows[0]!.name}, con ${horas(data.closingWindows[0]!.hoursLeft)}.`,
          dinero: null as string | null,
          desplegable: "Ver personas",
          contenido: (
            <ul className="space-y-1">
              {data.closingWindows.map((c) => (
                <li
                  key={c.conversationId}
                  className="flex items-baseline justify-between gap-3"
                >
                  <ContactoLink contactId={c.contactId} name={c.name} />
                  <span className="shrink-0 text-xs text-warning-text tabular-nums">
                    {c.hoursLeft <= 0 ? "se cierra ya" : `quedan ${horas(c.hoursLeft)}`}
                  </span>
                </li>
              ))}
            </ul>
          ),
        }
      : null,
    data.silentCount > 0
      ? {
          key: "silencio",
          num: data.silentCount,
          titulo:
            data.silentCount === 1
              ? "cliente en silencio hace más de una semana"
              : "clientes en silencio hace más de una semana",
          detalle: "Su último mensaje tiene más de una semana.",
          dinero:
            data.silentAmountCents > 0
              ? `${money(data.silentAmountCents)} en tratos que se enfrían`
              : null,
          desplegable: "Ver personas",
          contenido: (
            <>
              <ul className="space-y-1">
                {data.silent.map((s) => (
                  <li
                    key={s.leadId}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <ContactoLink contactId={s.contactId} name={s.name} />
                    <span className="shrink-0 text-xs text-text-3 tabular-nums">
                      {s.days} {s.days === 1 ? "día" : "días"}
                      {s.amountCents !== null ? ` · ${money(s.amountCents)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              {data.silentCount > data.silent.length && (
                <p className="mt-1.5 text-xs text-text-3">
                  y {data.silentCount - data.silent.length} más.
                </p>
              )}
            </>
          ),
        }
      : null,
    totalFallidos > 0
      ? {
          key: "fallidos",
          num: totalFallidos,
          titulo:
            totalFallidos === 1 ? "mensaje que no llegó" : "mensajes que no llegaron",
          detalle: "Meta rechazó el envío en los últimos 30 días.",
          dinero: null as string | null,
          desplegable: "Ver errores",
          contenido: (
            <ul className="space-y-1">
              {data.failedMessages.map((m) => (
                <li
                  key={m.error}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
                >
                  <span className="min-w-0 break-words text-sm">{m.error}</span>
                  <span className="shrink-0 text-xs text-text-3 tabular-nums">
                    {m.count} {m.count === 1 ? "vez" : "veces"} ·{" "}
                    {formatearFecha(m.lastAt, { zona, hoy: new Date() })}
                  </span>
                </li>
              ))}
            </ul>
          ),
        }
      : null,
  ].filter((a): a is NonNullable<typeof a> => a !== null).slice(0, 3);

  if (data.clean || avisos.length === 0) {
    return (
      <section aria-labelledby="t-hoy" className={cn(loading && "opacity-60 transition-opacity")}>
        <h3 id="t-hoy" className="sr-only">
          Para atender hoy
        </h3>
        <p className="flex items-center gap-2 border-b border-border py-2.5 text-[13px] text-success-text">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
          Nada pendiente: ni silencios, ni mensajes fallidos, ni ventanas por cerrarse.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="t-hoy"
      aria-busy={loading}
      className={cn(
        "rounded-2xl border border-border-strong bg-card px-4 py-3 sm:px-5",
        loading && "opacity-60 transition-opacity"
      )}
    >
      <h3 id="t-hoy" className="text-[15px] font-bold tracking-tight">
        Para atender hoy
      </h3>
      <ul className="mt-1">
        {avisos.map((a) => {
          const desplegado = abierto === a.key;
          const idLista = `hoy-${a.key}`;
          return (
            <li key={a.key} className="border-t border-border py-3 first:border-t-0 first:pt-1.5">
              <div className="grid grid-cols-[2.2rem_minmax(0,1fr)] items-start gap-x-3 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]">
                <span className="text-[25px] font-bold leading-none tabular-nums" aria-hidden>
                  {a.num}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    <span className="sr-only">{a.num} </span>
                    {a.titulo}
                  </p>
                  <p className="mt-0.5 text-xs text-text-3">{a.detalle}</p>
                </div>
                <div className="col-start-2 mt-1.5 flex flex-col items-start gap-1.5 sm:col-start-3 sm:mt-0 sm:items-end">
                  {a.dinero && (
                    <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums">
                      {a.dinero}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-expanded={desplegado}
                    aria-controls={idLista}
                    onClick={() => setAbierto(desplegado ? null : a.key)}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border-strong bg-card px-2.5 text-xs font-semibold text-text-2 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {desplegado ? "Ocultar" : `${a.desplegable} (${a.num})`}
                    <ChevronDown
                      className={cn("h-3.5 w-3.5 transition-transform", desplegado && "rotate-180")}
                      aria-hidden
                    />
                  </button>
                </div>
              </div>
              {desplegado && (
                <div
                  id={idLista}
                  className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-border bg-background px-3 py-2 sm:ml-[3.25rem]"
                >
                  {a.contenido}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Horas con coma decimal y sin ceros de más: «0,7 h», «3 h». */
function horas(n: number): string {
  const r = Math.round(n * 10) / 10;
  return `${String(r).replace(".", ",")} h`;
}

function ContactoLink({ contactId, name }: { contactId: string; name: string }) {
  return (
    <Link
      href={`/inbox?contact=${encodeURIComponent(contactId)}`}
      className="min-w-0 truncate text-sm font-medium text-brand-ink underline underline-offset-2 decoration-1 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {name}
    </Link>
  );
}
