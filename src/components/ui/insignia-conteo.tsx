import { cn } from "@/lib/utils";

export type FormaDeConteo = "circulo" | "capsula";

/** Forma del contador: 1–9 en círculo y 10 o más en cápsula. */
export function formaDeConteo(cantidad: number): FormaDeConteo {
  return cantidad >= 10 ? "capsula" : "circulo";
}

/**
 * Círculo (o cápsula desde 10) con el número, para una píldora de acento: el
 * botón «Imprimir» de Envíos y el de «Filtros» de Pedidos e Inventario.
 * `tamano="md"` (26 px) es el del botón de 44 px; `"sm"` (22 px) el de la
 * píldora de 38 px. Decorativo: el nombre accesible lo lleva el botón.
 */
export function InsigniaConteo({ cantidad, tamano = "md", className }: {
  cantidad: number;
  tamano?: "sm" | "md";
  className?: string;
}) {
  const n = Number.isFinite(cantidad) && cantidad > 0 ? Math.floor(cantidad) : 0;
  const forma = formaDeConteo(n);
  return (
    <span data-forma={forma} aria-hidden
      className={cn(
        "grid place-items-center rounded-full bg-background font-extrabold leading-none tabular-nums text-brand-ink",
        tamano === "md" ? "h-[26px] text-[13px]" : "h-[22px] text-[12px]",
        tamano === "md"
          ? forma === "capsula" ? "min-w-[26px] px-[7px]" : "w-[26px]"
          : forma === "capsula" ? "min-w-[22px] px-[6px]" : "w-[22px]",
        className,
      )}>
      {n}
    </span>
  );
}
