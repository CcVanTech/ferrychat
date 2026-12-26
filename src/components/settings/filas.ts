/** 123 — Filas de Equipo que abren el detalle; la abierta, como en Pedidos. */
export const CLASE_FILA =
  "flex min-h-[66px] w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring " +
  // Los extremos siguen el radio interior de la lista (borde de 1 px) para que el marco no se corte.
  "[li:first-child>&]:rounded-t-[calc(var(--radius-lg)-1px)] [li:last-child>&]:rounded-b-[calc(var(--radius-lg)-1px)]";

export const CLASE_FILA_ABIERTA =
  "bg-[color-mix(in_srgb,var(--accent-tint)_50%,var(--bg))] shadow-[inset_0_0_0_1px_var(--accent)]";
