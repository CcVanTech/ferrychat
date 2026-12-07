import { armarCsv, catalogoACsv, type ArticuloCsv } from "@/lib/inventario-csv";

/**
 * Selección múltiple de Artículos: lo puro. La exportación de la selección usa
 * el mismo formato (y encabezados) que `/api/inventory/export.csv`, así que el
 * archivo se puede volver a importar.
 */

/** CSV de los artículos elegidos, en el orden en que están en la lista. */
export function csvDeSeleccion<T extends ArticuloCsv & { id: string }>(
  items: readonly T[],
  ids: ReadonlySet<string>
): string {
  const elegidos = items.filter((i) => ids.has(i.id));
  return elegidos.length === 0 ? armarCsv([], []) : catalogoACsv(elegidos);
}

export type ResultadoEliminacion = "eliminado" | "desactivado" | "error";

function parte(n: number, singular: string, plural: string): string | null {
  return n === 0 ? null : `${n} ${n === 1 ? singular : plural}`;
}

function unir(partes: Array<string | null>): string {
  const presentes = partes.filter((p): p is string => p !== null);
  return presentes.length === 0 ? "Sin cambios." : `${presentes.join(", ")}.`;
}

/** «2 eliminados, 1 desactivado, 1 con error.» (omite lo que vale cero). */
export function resumenEliminacion(resultados: readonly ResultadoEliminacion[]): string {
  const cuenta = (r: ResultadoEliminacion) => resultados.filter((x) => x === r).length;
  return unir([
    parte(cuenta("eliminado"), "eliminado", "eliminados"),
    parte(cuenta("desactivado"), "desactivado", "desactivados"),
    parte(cuenta("error"), "con error", "con error"),
  ]);
}

/** «3 desactivados, 1 con error.» */
export function resumenDesactivacion(resultados: readonly boolean[]): string {
  const bien = resultados.filter(Boolean).length;
  return unir([
    parte(bien, "desactivado", "desactivados"),
    parte(resultados.length - bien, "con error", "con error"),
  ]);
}

/** Texto de la barra: «1 seleccionado» / «3 seleccionados». */
export function textoSeleccionados(n: number): string {
  return `${n} ${n === 1 ? "seleccionado" : "seleccionados"}`;
}
