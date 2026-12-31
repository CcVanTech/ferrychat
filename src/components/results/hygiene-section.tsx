"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronDown, Clock, MessageCircle, TriangleAlert } from "lucide-react";
import type { HygieneBlockDto } from "@/lib/analytics";
import { formatearFecha } from "@/lib/fechas";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { useZonaNegocio } from "@/components/zona-negocio";
import { enlaceTexto } from "./menu-grafica";
import { importeResultados } from "./resultados";
import { HoySkeleton } from "./skeleton";

export function HygieneSection({
  data, loading, error, currency, bandeja,
}: {
  data: HygieneBlockDto | null;
  loading: boolean;
  error: string | null;
  currency: string;
  bandeja: boolean;
}) {
  const zona = useZonaNegocio();
  if (!data) return error ? <p className="py-2 text-sm text-danger-text" role="status">{error}</p> : <HoySkeleton />;

  const dinero = (cents: number) => importeResultados(cents, currency);
  const primera = data.closingWindows[0];
  const ventanas = data.closingWindows.length;
  const fallidos = data.failedMessages.reduce((a, m) => a + m.count, 0);

  return (
    <section aria-busy={loading} className={cn("space-y-2", loading && "opacity-60 transition-opacity")}>
      <h3 className="text-sm font-bold">Para atender hoy</h3>
      {data.clean && <p className="flex items-center gap-2 py-2 text-sm text-success-text"><CheckCircle2 className="size-4" aria-hidden />Sin alertas urgentes</p>}
      {primera && (
        <Aviso urgente titulo={`${ventanas} ${ventanas === 1 ? "ventana por cerrarse" : "ventanas por cerrarse"}`}
          icono={<Clock className="size-4" />} detalle={<>
            {primera.hoursLeft <= 0 ? "La primera se cierra ya." : `La primera, en ${tiempo(primera.hoursLeft)}.`}
            <span className="hidden sm:inline"> Se muestran las que cierran en menos de {data.closingWithinHours} h.</span>
          </>}>
          <Personas filas={data.closingWindows.map((c) => <Persona key={c.conversationId} {...c} bandeja={bandeja}
            detalle={c.hoursLeft <= 0 ? "Se cierra ya" : `Quedan ${tiempo(c.hoursLeft)}`} />)} />
        </Aviso>
      )}
      {data.silentCount > 0 && (
        <Aviso titulo={`${data.silentCount} ${data.silentCount === 1 ? "cliente en silencio" : "clientes en silencio"}`}
          icono={<MessageCircle className="size-4" />} detalle={<>
            {data.silentAmountCents > 0 && <strong className="text-foreground">{dinero(data.silentAmountCents)} en riesgo. </strong>}
            <span className={data.silentAmountCents > 0 ? "hidden sm:inline" : undefined}>Más de {data.silenceDays} días sin contestar.</span>
          </>}>
          <Personas restantes={data.silentCount - data.silent.length}
            filas={data.silent.map((s) => <Persona key={s.leadId} {...s} bandeja={bandeja}
              detalle={`${s.days} días${s.amountCents === null ? "" : ` · ${dinero(s.amountCents)}`}`} />)} />
        </Aviso>
      )}
      {fallidos > 0 && (
        <Aviso fallido titulo={`${fallidos} ${fallidos === 1 ? "mensaje que no llegó" : "mensajes que no llegaron"}`}
          icono={<TriangleAlert className="size-4" />} detalle="El cliente no los ha visto.">
          <ul className="divide-y">
            {data.failedMessages.map((m) => <li key={m.error} className="flex flex-wrap justify-between gap-2 py-2 text-xs">
              <span className="min-w-0 break-words font-semibold">{m.error}</span>
              <span className="text-text-3">{m.count} {m.count === 1 ? "vez" : "veces"} · {formatearFecha(m.lastAt, { zona })}</span>
            </li>)}
          </ul>
        </Aviso>
      )}
    </section>
  );
}

const VISIBLES = 5;

/** Las primeras 5 personas; «Ver las N» muestra el resto ya cargado. */
function Personas({ filas, restantes = 0 }: { filas: ReactNode[]; restantes?: number }) {
  const [todas, setTodas] = useState(false);
  return <>
    <ul className="divide-y">{todas ? filas : filas.slice(0, VISIBLES)}</ul>
    {filas.length > VISIBLES && !todas
      ? <p className="py-2 max-sm:py-3.5"><button type="button" className={enlaceTexto} onClick={() => setTodas(true)}>Ver las {filas.length}</button></p>
      : restantes > 0 && <p className="py-1 text-xs text-text-3">Y {restantes} más.</p>}
  </>;
}

function Aviso({ urgente, fallido, titulo, icono, detalle, children }: {
  urgente?: boolean; fallido?: boolean; titulo: string; icono: ReactNode; detalle: ReactNode; children: ReactNode;
}) {
  const id = useId();
  const [abierto, abrir] = useState(false);
  return (
    <div className={cn("rounded-xl", urgente && "bg-warning-tint ring-1 ring-inset ring-warning")}>
      <button type="button" aria-expanded={abierto} aria-controls={id} onClick={() => abrir(!abierto)}
        className={cn("flex min-h-12 w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:gap-3 sm:px-3",
          !urgente && "hover:bg-accent")}>
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-ink",
          urgente && "hidden bg-warning text-[var(--on-color-oscuro)] sm:grid", fallido && "bg-danger-tint text-danger-text")} aria-hidden>{icono}</span>
        {urgente && <span className="rounded-full border border-warning-text px-2 py-0.5 text-[11px] font-bold text-warning-text">Urgente</span>}
        <span className="min-w-0 flex-1 text-xs">
          <strong className="text-sm sm:mr-2">{titulo}</strong>
          <span className={cn("block text-text-3 sm:inline", fallido && "hidden sm:inline")}>{detalle}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-text-2 transition-transform", abierto && "rotate-180")} aria-hidden />
      </button>
      <div id={id} hidden={!abierto} className="mx-2 mb-2 max-h-60 overflow-y-auto rounded-lg border bg-card px-3">
        {children}
      </div>
    </div>
  );
}

function tiempo(h: number) {
  const minutos = Math.ceil(h * 60);
  if (minutos < 60) return `${minutos} min`;
  const resto = minutos % 60;
  return `${Math.floor(minutos / 60)} h${resto > 0 ? ` ${resto} min` : ""}`;
}

function Persona({ contactId, name, detalle, bandeja }: { contactId: string; name: string; detalle: string; bandeja: boolean }) {
  return <li className="flex items-center justify-between gap-2 py-1">
    <div className="min-w-0 break-words text-xs">
      <p className="font-semibold">{name}</p><p className="text-text-3">{detalle}</p>
    </div>
    {bandeja && <Link href={`/inbox?contact=${encodeURIComponent(contactId)}`}
      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11 shrink-0")} aria-label={`Responder a ${name}`}>Responder</Link>}
  </li>;
}
