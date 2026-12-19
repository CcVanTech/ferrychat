/**
 * Lógica pura de la fila de la vista «Lista» del cajón de pedido: la cantidad escogida como
 * texto simple («10 sacos», «10 mil sacos», «1.2 M sacos»), el texto de «Máx. N» y los nombres
 * accesibles del lápiz. Sin «×» ni multiplicaciones: el importe se lee en el total de la fila.
 */

/** Desde aquí la cantidad se abrevia («10 mil»); por debajo se escribe completa. */
export const UMBRAL_ABREVIAR = 10_000;

/** «saco» → «sacos» salvo que la cantidad sea exactamente 1. */
export function unidadConPlural(cantidad: number, unidad: string): string {
  return `${unidad}${cantidad === 1 ? "" : "s"}`;
}

/** Un decimal como mucho, sin «.0». */
function unDecimal(v: number): string {
  const t = (Math.round(v * 10) / 10).toFixed(1);
  return t.endsWith(".0") ? t.slice(0, -2) : t;
}

/** 9 999 → «9999»; 10 000 → «10 mil»; 1 250 000 → «1.3 M». */
export function abreviarCantidad(cantidad: number): string {
  if (!Number.isFinite(cantidad) || cantidad < UMBRAL_ABREVIAR) return String(cantidad);
  return cantidad < 1_000_000 ? `${unDecimal(cantidad / 1000)} mil` : `${unDecimal(cantidad / 1_000_000)} M`;
}

/** Número exacto con separador de miles, para el `title` de la cantidad abreviada. */
export function cantidadExacta(cantidad: number): string {
  return String(cantidad).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** «10 sacos» / «10 mil sacos»; `exacto` va al `title` (solo si se abrevió). */
export function textoCantidadFila(cantidad: number, unidad: string): { corto: string; exacto: string } {
  const u = unidadConPlural(cantidad, unidad);
  return { corto: `${abreviarCantidad(cantidad)} ${u}`, exacto: `${cantidadExacta(cantidad)} ${u}` };
}

/** Nombre accesible del lápiz: «Cambiar cantidad de Cemento: 10 sacos». */
export const etiquetaLapiz = (nombre: string, cantidad: number, unidad: string): string =>
  `Cambiar cantidad de ${nombre}: ${cantidad} ${unidadConPlural(cantidad, unidad)}`;

export const textoMaximo = (max: number): string => `Máx. ${max}`;

/** ¿La cantidad llegó al tope? Sin tope conocido, nunca. */
export const enTope = (cantidad: number, max: number | undefined): boolean => max !== undefined && cantidad >= max;

/** ¿Esta fila tiene un cambio sin guardar? Solo si hay un dato fiable de lo guardado. */
export const cambioSinGuardar = (cantidad: number, guardada: number | undefined): boolean =>
  guardada !== undefined && guardada !== cantidad;
