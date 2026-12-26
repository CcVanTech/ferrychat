/**
 * Recuento de la selección de un listado, con un solo formato en todas las pantallas:
 * «0 seleccionados», «1 seleccionado», «N seleccionados».
 */
export function textoSeleccionados(n: number): string {
  return `${n} ${n === 1 ? "seleccionado" : "seleccionados"}`;
}

/** Estado de la casilla maestra de un listado: ninguna, algunas (parcial) o todas las filas visibles. */
export type EstadoMaestra = "ninguna" | "parcial" | "todas";

/** `elegidas` son las filas seleccionadas y `visibles` las que hoy muestra el listado tras filtros. */
export function estadoMaestra(elegidas: number, visibles: number): EstadoMaestra {
  if (elegidas <= 0 || visibles <= 0) return "ninguna";
  return elegidas >= visibles ? "todas" : "parcial";
}

/** Pulsar la maestra: marcada → quitar todo; vacía o parcial → seleccionar todos los visibles. */
export function alPulsarMaestra(estado: EstadoMaestra): "seleccionar-todos" | "quitar" {
  return estado === "todas" ? "quitar" : "seleccionar-todos";
}

/**
 * Texto del enlace «Seleccionar todos» de la barra de lote. Con filtros activos el alcance son solo las
 * filas visibles, así que se dice cuántas («Seleccionar los 7»); sin filtros, «Seleccionar todos».
 * (Hasta que haya paginación de servidor, el alcance siempre son los visibles.)
 */
export function textoSeleccionarTodos(visibles: number, hayFiltros: boolean): string {
  return hayFiltros ? `Seleccionar los ${visibles}` : "Seleccionar todos";
}
