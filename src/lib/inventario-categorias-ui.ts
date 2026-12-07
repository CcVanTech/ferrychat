/**
 * 081 — Reglas puras de la pestaña «Categorías» y del selector de categoría de
 * un artículo: reorden, destino al eliminar y mensajes de error en español.
 */

export type CategoriaDto = {
  id: string;
  name: string;
  position: number;
  active: boolean;
  icon: string | null;
  itemCount: number;
};

// ── Orden ───────────────────────────────────────────────────────────────────

/** Mueve un elemento a otro índice (copia; índices fuera de rango no cambian nada). */
export function moverIndice<T>(lista: readonly T[], desde: number, hasta: number): T[] {
  const copia = [...lista];
  if (desde === hasta || desde < 0 || hasta < 0 || desde >= copia.length || hasta >= copia.length) return copia;
  const [elemento] = copia.splice(desde, 1);
  copia.splice(hasta, 0, elemento as T);
  return copia;
}

/** Sube (-1) o baja (+1) una categoría una posición. En el borde no cambia nada. */
export function moverCategoria(ids: readonly string[], id: string, delta: -1 | 1): string[] {
  const desde = ids.indexOf(id);
  if (desde === -1) return [...ids];
  return moverIndice(ids, desde, desde + delta);
}

/** Resultado de soltar `activo` sobre `sobre` al arrastrar. */
export function reordenarPorArrastre(ids: readonly string[], activo: string, sobre: string | null): string[] {
  if (!sobre || activo === sobre) return [...ids];
  const desde = ids.indexOf(activo);
  const hasta = ids.indexOf(sobre);
  if (desde === -1 || hasta === -1) return [...ids];
  return moverIndice(ids, desde, hasta);
}

export function mismoOrden(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** Las categorías en el orden de `ids`; las que no están en la lista van al final, en su orden. */
export function ordenarCategoriasPor<T extends { id: string }>(categorias: readonly T[], ids: readonly string[]): T[] {
  const porId = new Map(categorias.map((c) => [c.id, c]));
  const ordenadas = ids.map((id) => porId.get(id)).filter((c): c is T => Boolean(c));
  const resto = categorias.filter((c) => !ids.includes(c.id));
  return [...ordenadas, ...resto];
}

/** Texto para el anuncio de «Subir/Bajar»: «Café, posición 2 de 5». */
export function textoPosicion(nombre: string, indice: number, total: number): string {
  return `${nombre}, posición ${indice + 1} de ${total}`;
}

// ── Eliminar ────────────────────────────────────────────────────────────────

export const DESTINO_SIN_CATEGORIA = "none";

export type DestinoEliminar = { valor: string; etiqueta: string };

/** Otras categorías ACTIVAS y «Sin categoría» (la API rechaza destinos inactivos o la misma). */
export function destinosDeEliminacion(categorias: readonly CategoriaDto[], eliminarId: string): DestinoEliminar[] {
  return [
    ...categorias.filter((c) => c.id !== eliminarId && c.active).map((c) => ({ valor: c.id, etiqueta: c.name })),
    { valor: DESTINO_SIN_CATEGORIA, etiqueta: "Sin categoría" },
  ];
}

/** Sin artículos se elimina directo; con artículos hace falta un destino elegido. */
export function puedeConfirmarEliminar(itemCount: number, destino: string): boolean {
  return itemCount <= 0 || destino.trim() !== "";
}

/** `moveTo` para la API: nada si no hay artículos que mover. */
export function moveToParaApi(itemCount: number, destino: string): string | undefined {
  return itemCount > 0 && destino.trim() !== "" ? destino : undefined;
}

export function textoEliminar(nombre: string, itemCount: number): string {
  if (itemCount <= 0) return `«${nombre}» no tiene artículos: se eliminará sin más.`;
  const articulos = itemCount === 1 ? "1 artículo" : `${itemCount} artículos`;
  return `«${nombre}» tiene ${articulos}. Elige a dónde van antes de eliminarla; los artículos no se borran.`;
}

// ── Mensajes de error ───────────────────────────────────────────────────────

/** Mensaje en español para un error de las rutas de categorías. */
export function mensajeErrorCategoria(status: number | null, code: string | null): string {
  switch (code) {
    case "categoria_existe": return "Ya existe una categoría con ese nombre.";
    case "icono_invalido": return "Ese ícono no está en la lista. Elige otro.";
    case "categoria_con_articulos": return "La categoría ya tiene artículos. Elige a dónde van y vuelve a intentar.";
    case "conflicto": return "Se asignó un artículo a la categoría mientras se eliminaba. Intenta de nuevo.";
    case "moveTo_invalido": return "El destino ya no es válido: elige otra categoría activa o «Sin categoría».";
    case "orden_incompleto": return "La lista de categorías cambió. Se actualizó; vuelve a ordenar.";
    case "forbidden": return "Solo un administrador puede cambiar las categorías.";
    case "not_found": return "La categoría ya no existe. Se actualizó la lista.";
    case "invalid_body": return "Revisa el nombre de la categoría.";
    default: break;
  }
  if (status === 403) return "Solo un administrador puede cambiar las categorías.";
  if (status === 404) return "La categoría ya no existe. Se actualizó la lista.";
  return "No se pudo completar la acción. Intenta de nuevo.";
}

/** Mensaje al asignar categoría a un artículo (422 de POST/PATCH `/api/inventory`). */
export function mensajeErrorCategoriaArticulo(code: string | null): string | null {
  if (code === "categoria_invalida") return "Esa categoría ya no existe. Elige otra.";
  if (code === "categoria_inactiva") return "Esa categoría está inactiva. Elige otra o reactívala en Categorías.";
  return null;
}

// ── Selector de categoría de un artículo ────────────────────────────────────

export type OpcionCategoria = { valor: string; etiqueta: string };

/** Activas + la actual aunque esté inactiva («(inactiva)»). «Sin categoría» es el valor vacío. */
export function opcionesCategoriaArticulo(
  categorias: readonly CategoriaDto[],
  actualId: string | null
): OpcionCategoria[] {
  return categorias
    .filter((c) => c.active || c.id === actualId)
    .map((c) => ({ valor: c.id, etiqueta: c.active ? c.name : `${c.name} (inactiva)` }));
}

/** Una lectura segura del cuerpo `{ error: { code } }` de una respuesta fallida. */
export async function codigoDeError(response: Response | null): Promise<string | null> {
  if (!response) return null;
  try {
    const cuerpo = (await response.json()) as { error?: { code?: unknown } };
    return typeof cuerpo.error?.code === "string" ? cuerpo.error.code : null;
  } catch {
    return null;
  }
}

/** Una categoría que el filtro/lista puede nombrar. */
export function nombreDeCategoria(categorias: readonly CategoriaDto[], id: string | null | undefined): string | null {
  if (!id) return null;
  return categorias.find((c) => c.id === id)?.name ?? null;
}
