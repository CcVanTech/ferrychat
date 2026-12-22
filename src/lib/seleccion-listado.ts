/**
 * Recuento de la selección de un listado, con un solo formato en todas las pantallas:
 * «0 seleccionados», «1 seleccionado», «N seleccionados».
 */
export function textoSeleccionados(n: number): string {
  return `${n} ${n === 1 ? "seleccionado" : "seleccionados"}`;
}
