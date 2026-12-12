"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Alterna `valor` en `actuales` (modo múltiple); devuelve una lista nueva. */
export function alternarValor<V extends string>(actuales: ReadonlyArray<V>, valor: V): V[] {
  return actuales.includes(valor) ? actuales.filter((v) => v !== valor) : [...actuales, valor];
}

/**
 * Chip de filtro: un botón con `aria-pressed`. Marcado, muestra un ✓ interno
 * (no depende solo del color) y relleno de marca.
 */
export function ChipFiltro({
  marcado, onClick, children, deshabilitado, className,
}: {
  marcado: boolean;
  onClick: () => void;
  children: ReactNode;
  deshabilitado?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={marcado}
      disabled={deshabilitado}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-9 items-center whitespace-nowrap gap-1.5 rounded-full border px-3 text-[13px] font-semibold leading-none before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        marcado ? "border-primary bg-brand-tint text-brand-ink" : "border-input bg-background text-foreground hover:bg-accent",
        className
      )}
    >
      {marcado && <Check className="h-3.5 w-3.5" aria-hidden />}
      {children}
    </button>
  );
}

type Opcion<V extends string> = { valor: V; etiqueta: ReactNode };

/**
 * Grupo de chips. `multiple`: cualquier combinación (`valor` es una lista).
 * Una opción: `valor` es la elegida y volver a pulsarla la desmarca solo si
 * `permitirVacio`.
 */
export function GrupoChipsFiltro<V extends string>(
  props: {
    opciones: ReadonlyArray<Opcion<V>>;
    etiqueta: string;
    className?: string;
    /** Clases extra para cada chip (p. ej. menos padding en un panel estrecho). */
    chipClassName?: string;
  } & (
    | { multiple: true; valor: ReadonlyArray<V>; onCambio: (valor: V[]) => void }
    | { multiple?: false; valor: V | null; onCambio: (valor: V | null) => void; permitirVacio?: boolean }
  )
) {
  return (
    <div role="group" aria-label={props.etiqueta} className={cn("flex flex-wrap gap-2", props.className)}>
      {props.opciones.map((o) => {
        const marcado = props.multiple ? props.valor.includes(o.valor) : props.valor === o.valor;
        return (
          <ChipFiltro
            key={o.valor}
            marcado={marcado}
            className={props.chipClassName}
            onClick={() => {
              if (props.multiple) props.onCambio(alternarValor(props.valor, o.valor));
              else if (marcado) { if (props.permitirVacio) props.onCambio(null); }
              else props.onCambio(o.valor);
            }}
          >
            {o.etiqueta}
          </ChipFiltro>
        );
      })}
    </div>
  );
}
