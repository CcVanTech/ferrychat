"use client";

import type { ComponentPropsWithRef } from "react";
import { SlidersHorizontal } from "lucide-react";
import { InsigniaConteo } from "@/components/ui/insignia-conteo";
import { cn } from "@/lib/utils";

/** Nombre accesible del botón: «Filtros» sin filtros; «Filtros, N activos» con ellos. */
export function etiquetaDeFiltros(activos: number): string {
  const n = Number.isFinite(activos) && activos > 0 ? Math.floor(activos) : 0;
  return n > 0 ? `Filtros, ${n} activos` : "Filtros";
}

/**
 * Botón «Filtros» compartido por Pedidos e Inventario: píldora de 38 px de alto
 * visible con área táctil de 44 px (`before:` con 3 px arriba y abajo, sin
 * mover la barra).
 *  - Sin filtros: píldora blanca con borde, icono y «Filtros», sin número.
 *  - Con filtros (o abierto): píldora azul (primary) con texto e icono en
 *    primary-foreground y el contador en su insignia (cápsula desde 10).
 */
export function BotonFiltros({
  activos = 0, abierto = false, className, ...props
}: {
  /** Filtros distintos del valor por defecto (estado, entrega, fecha…). */
  activos?: number;
  /** El panel o la hoja que abre está a la vista: se pinta como activo. */
  abierto?: boolean;
} & Omit<ComponentPropsWithRef<"button">, "children">) {
  const n = Number.isFinite(activos) && activos > 0 ? Math.floor(activos) : 0;
  const encendido = abierto || n > 0;
  return (
    <button
      type="button"
      {...props}
      aria-label={etiquetaDeFiltros(n)}
      className={cn(
        "relative inline-flex h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13.5px] font-bold",
        // El pseudo se mide desde dentro del borde (1 px por lado): 4 px arriba y abajo = 36 + 8 = 44 px.
        "before:absolute before:inset-x-0 before:-inset-y-[4px] before:content-['']",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        encendido
          ? "border-primary bg-primary text-primary-foreground hover:bg-brand-hover"
          : "border-input bg-background text-foreground hover:bg-accent",
        className,
      )}
    >
      <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden />
      Filtros
      {n > 0 && <InsigniaConteo cantidad={n} tamano="sm" />}
    </button>
  );
}
