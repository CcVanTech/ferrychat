import type { Apariencia, DemoArticulo } from "./tipos";

/** Mezcla la categoría y apariencia por SKU en el catálogo de una demo (dato puro). */
export function conApariencia(
  articulos: DemoArticulo[],
  apariencia: Record<string, Apariencia>
): DemoArticulo[] {
  return articulos.map((a) => ({ ...a, ...apariencia[a.sku] }));
}
