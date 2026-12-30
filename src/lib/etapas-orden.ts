/**
 * 141 — Orden de las etapas del pipeline: funciones puras para reordenar por
 * arrastre y calcular las posiciones que se guardan por PATCH. Sin React ni
 * red aquí, para probarlas directo.
 *
 * `pipeline_stage` solo tiene un índice NO único sobre (organization_id,
 * position), así que no hay colisión transitoria al reasignar: los PATCH
 * pueden ir en paralelo y se renumeran las posiciones 0..n-1 en el orden
 * resultante (también sanea huecos o duplicados previos).
 */

export type EtapaConPosicion = { id: string; position: number };

/** Las etapas ordenadas por `position`, sin mutar la lista original. */
export function ordenarEtapas<T extends { position: number }>(
  etapas: readonly T[]
): T[] {
  return [...etapas].sort((a, b) => a.position - b.position);
}

/** Mueve un elemento a otro índice (copia; índices fuera de rango no cambian nada). */
export function moverIndice<T>(
  lista: readonly T[],
  desde: number,
  hasta: number
): T[] {
  const copia = [...lista];
  if (
    desde === hasta ||
    desde < 0 ||
    hasta < 0 ||
    desde >= copia.length ||
    hasta >= copia.length
  ) {
    return copia;
  }
  const [elemento] = copia.splice(desde, 1);
  copia.splice(hasta, 0, elemento as T);
  return copia;
}

/**
 * Orden nuevo tras soltar la etapa `activo` sobre `sobre`: `activo` toma el
 * índice de `sobre` y el resto se corre igual que el arrastre visual. Si no
 * hay destino o son la misma, devuelve una copia sin cambios.
 */
export function reordenarPorArrastre(
  ids: readonly string[],
  activo: string,
  sobre: string | null
): string[] {
  if (!sobre || activo === sobre) return [...ids];
  const desde = ids.indexOf(activo);
  const hasta = ids.indexOf(sobre);
  if (desde === -1 || hasta === -1) return [...ids];
  return moverIndice(ids, desde, hasta);
}

export function mismoOrden(
  a: readonly string[],
  b: readonly string[]
): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** Las etapas en el orden de `ids`; las que falten van al final por `position`. */
export function ordenarEtapasPor<T extends EtapaConPosicion>(
  etapas: readonly T[],
  ids: readonly string[]
): T[] {
  const porId = new Map(etapas.map((e) => [e.id, e]));
  const ordenadas = ids
    .map((id) => porId.get(id))
    .filter((e): e is T => Boolean(e));
  const resto = ordenarEtapas(etapas).filter((e) => !ids.includes(e.id));
  return [...ordenadas, ...resto];
}

export type CambioPosicion = { id: string; position: number };

/**
 * Posiciones a guardar para dejar la base en el orden `orden`: la primera
 * etapa queda en 0, la siguiente en 1 y así hasta n-1. Si `orden` no trae
 * alguna etapa existente, se agrega al final por su `position` actual. Solo
 * devuelve las etapas cuya posición cambia, para no PATCHear de más.
 */
export function cambiosDePosicion(
  orden: readonly string[],
  etapas: readonly EtapaConPosicion[]
): CambioPosicion[] {
  const completo = ordenarEtapasPor(etapas, orden).map((e) => e.id);
  const actual = new Map(etapas.map((e) => [e.id, e.position]));
  const cambios: CambioPosicion[] = [];
  completo.forEach((id, indice) => {
    if (actual.get(id) !== indice) cambios.push({ id, position: indice });
  });
  return cambios;
}
