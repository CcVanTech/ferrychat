/**
 * 080 — Estado de stock de un artículo, sin depender de la BD.
 *
 * El mínimo es un aviso, no un tope: con existencia igual o por debajo del
 * mínimo hay que decirlo. Sin existencia es «agotado», que es distinto de
 * «bajo»: uno se puede vender con aviso, el otro no.
 */
export type EstadoDeStock = "normal" | "bajo" | "agotado";

export function estadoDeStock(item: {
  stock: number;
  minimumStock: number;
}): EstadoDeStock {
  if (item.stock <= 0) return "agotado";
  if (item.stock <= item.minimumStock) return "bajo";
  return "normal";
}

/** Texto del aviso; `null` cuando no hay nada que avisar. */
export const ETIQUETA_ESTADO_DE_STOCK: Record<EstadoDeStock, string | null> = {
  normal: null,
  bajo: "Stock bajo",
  agotado: "Agotado",
};
