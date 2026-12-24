/**
 * 115 — Margen bruto estimado (C06b). Puro, sin base de datos ni UI.
 *
 * Venta neta = precio unitario sin impuesto × cantidad − descuento de la línea.
 * Costo total = costo unitario × cantidad. Margen = venta neta − costo total.
 * Porcentaje = margen / venta neta × 100, redondeado a dos decimales; si la
 * venta neta es cero no hay porcentaje. Negativo = se vende a pérdida.
 *
 * Sin costo registrado NO se estima nada: quien llama debe pasar un costo
 * conocido (cero es un costo conocido, distinto de ausente).
 */

export type EntradaMargen = {
  precioUnitarioMinor: number;
  costoUnitarioMinor: number;
  cantidad?: number;
  /** Descuento total de la línea, en unidades menores. */
  descuentoMinor?: number;
};

export type Margen = {
  ventaNetaMinor: number;
  costoTotalMinor: number;
  margenMinor: number;
  /** `null` cuando la venta neta es cero: no se divide entre cero. */
  porcentaje: number | null;
  perdida: boolean;
};

const esEnteroNoNegativo = (valor: number) => Number.isSafeInteger(valor) && valor >= 0;

export function calcularMargen(entrada: EntradaMargen): Margen | null {
  const cantidad = entrada.cantidad ?? 1;
  const descuento = entrada.descuentoMinor ?? 0;
  if (
    !esEnteroNoNegativo(entrada.precioUnitarioMinor) ||
    !esEnteroNoNegativo(entrada.costoUnitarioMinor) ||
    !esEnteroNoNegativo(descuento) ||
    !Number.isSafeInteger(cantidad) || cantidad <= 0
  ) return null;

  const bruto = entrada.precioUnitarioMinor * cantidad;
  const ventaNeta = bruto - descuento;
  const costoTotal = entrada.costoUnitarioMinor * cantidad;
  if (!Number.isSafeInteger(bruto) || ventaNeta < 0 || !Number.isSafeInteger(costoTotal)) return null;

  const margenMinor = ventaNeta - costoTotal;
  if (!Number.isSafeInteger(margenMinor)) return null;

  let porcentaje: number | null = null;
  if (ventaNeta > 0) {
    const valor = Math.round((margenMinor / ventaNeta) * 10000) / 100;
    porcentaje = Object.is(valor, -0) ? 0 : valor;
  }
  return { ventaNetaMinor: ventaNeta, costoTotalMinor: costoTotal, margenMinor, porcentaje, perdida: margenMinor < 0 };
}

/** Margen de un artículo sin descuento; `null` si no hay costo registrado. */
export function margenDeArticulo(precioUnitarioMinor: number, costoUnitarioMinor: number | null | undefined): Margen | null {
  if (costoUnitarioMinor === null || costoUnitarioMinor === undefined) return null;
  return calcularMargen({ precioUnitarioMinor, costoUnitarioMinor });
}
