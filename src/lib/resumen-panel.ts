/** Resúmenes de una línea para las secciones plegables de Detalles. */

/** «Sin datos», «1 dato», «4 datos». */
export function resumenFicha(n: number): string {
  if (n <= 0) return "Sin datos";
  return n === 1 ? "1 dato" : `${n} datos`;
}

/** «Sin notas» o la primera línea con contenido, recortada a `max` caracteres. */
export function resumenNotas(texto: string, max = 28): string {
  const primera = texto.split("\n").map((l) => l.trim()).find((l) => l !== "");
  if (!primera) return "Sin notas";
  return primera.length > max ? `${primera.slice(0, max - 1).trimEnd()}…` : primera;
}
