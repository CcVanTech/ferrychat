"use client";

import { useId, type ReactNode } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { comparacionEnPalabras, partesImporte, tamanoImporteImportante, trazoMini, type Tono } from "./resultados";

/** Tarjeta Lienzo: los datos viven encima, la serie decorativa abajo a la derecha. */
export function Marco({ label, icono: Icono, valor, serie, detalle, pie }: {
  label: string; icono: LucideIcon; valor: string; serie?: number[]; detalle: ReactNode; pie: ReactNode;
}) {
  const id = useId();
  const { entero, decimal } = partesImporte(valor);
  const trazo = serie ? trazoMini(serie) : null;
  return (
    <article className="relative isolate flex min-h-[132px] min-w-0 flex-col gap-1.5 overflow-hidden rounded-2xl border border-border-strong bg-popover px-3.5 py-3 shadow-sm sm:min-h-[142px]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-text-2">{label}</p>
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-tint text-brand-ink" aria-hidden>
          <Icono className="size-4" strokeWidth={1.8} />
        </span>
      </div>
      <p className={cn("font-extrabold leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere]", tamanoImporteImportante(valor.length))}>
        {entero}{decimal && <span className="text-[0.56em] font-bold text-text-2">{decimal}</span>}
      </p>
      {detalle}
      <div className={cn("mt-auto min-h-6 content-end", trazo && "max-w-[61%]")}>{pie}</div>
      {trazo && (
        <svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden
          className="pointer-events-none absolute bottom-1 right-1 -z-10 h-[38px] w-[37%] text-brand-ink [mask-image:linear-gradient(90deg,transparent,currentColor_70%)]">
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity={0.2} />
            <stop offset="1" stopColor="currentColor" stopOpacity={0} />
          </linearGradient></defs>
          <path d={trazo.area} fill={`url(#${id})`} />
          <path d={trazo.linea} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </article>
  );
}

export function Variacion({ c }: { c: NonNullable<ReturnType<typeof comparacionEnPalabras>> }) {
  const color: Record<Tono, string> = {
    mejor: "bg-success-tint text-success-text",
    peor: "bg-danger-tint text-danger-text",
    neutro: "bg-muted text-text-2",
  };
  const Icono = c.direccion === "sube" ? ArrowUpRight : c.direccion === "baja" ? ArrowDownRight : ArrowRight;
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums", color[c.tono])}>
    <Icono className="size-3 shrink-0" aria-hidden /><span className="sr-only">Frente al periodo anterior: </span>{c.corto}
  </span>;
}
