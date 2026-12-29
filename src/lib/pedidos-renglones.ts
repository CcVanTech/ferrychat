/**
 * 082 — Lógica pura de los renglones del cajón de pedido: la vista elegida
 * (Cómoda o Lista), la selección y el quitar/deshacer por posición.
 *
 * La vista es preferencia de ese navegador, como los borradores (051): clave
 * propia, nada viaja al servidor y ningún fallo de almacenamiento rompe la
 * pantalla. Sin valor —o con uno roto— manda la Cómoda.
 */

export type VistaCajon = "comoda" | "lista";

export const CLAVE_VISTA_CAJON = "ferrychat.pedidos.cajon-vista";

export const VISTA_CAJON_POR_DEFECTO: VistaCajon = "comoda";

type Almacen = Pick<Storage, "getItem" | "setItem">;

export function normalizarVistaCajon(valor: unknown): VistaCajon {
  return valor === "lista" || valor === "comoda" ? valor : VISTA_CAJON_POR_DEFECTO;
}

export function leerVistaCajon(almacen: Almacen | null | undefined): VistaCajon {
  try {
    return normalizarVistaCajon(almacen?.getItem(CLAVE_VISTA_CAJON));
  } catch {
    return VISTA_CAJON_POR_DEFECTO;
  }
}

export function guardarVistaCajon(almacen: Almacen | null | undefined, vista: VistaCajon): void {
  try {
    almacen?.setItem(CLAVE_VISTA_CAJON, vista);
  } catch {
    /* cuota o modo privado: la vista sigue valiendo en esta sesión */
  }
}

/** Alterna un id sin mutar el conjunto recibido. */
export function alternarSeleccion(sel: ReadonlySet<string>, id: string): Set<string> {
  const siguiente = new Set(sel);
  if (siguiente.has(id)) siguiente.delete(id); else siguiente.add(id);
  return siguiente;
}

/** Deja solo los ids que siguen existiendo (tras un quitar o una recarga). */
export function seleccionVigente(sel: ReadonlySet<string>, ids: ReadonlyArray<string>): Set<string> {
  const vivos = new Set(ids);
  return new Set([...sel].filter((id) => vivos.has(id)));
}

export type RenglonQuitado<T> = { item: T; indice: number };

/** Separa lo seleccionado de lo que queda y recuerda la posición original de cada renglón. */
export function quitarSeleccionados<T>(
  filas: ReadonlyArray<T>, idDe: (fila: T) => string, sel: ReadonlySet<string>,
): { restantes: T[]; quitados: RenglonQuitado<T>[] } {
  const quitados: RenglonQuitado<T>[] = [];
  const restantes: T[] = [];
  filas.forEach((fila, indice) => {
    if (sel.has(idDe(fila))) quitados.push({ item: fila, indice }); else restantes.push(fila);
  });
  return { restantes, quitados };
}

/** Devuelve los renglones quitados a su posición original (sin duplicar los que ya volvieron). */
export function restaurarQuitados<T>(
  filas: ReadonlyArray<T>, quitados: ReadonlyArray<RenglonQuitado<T>>, idDe: (fila: T) => string,
): T[] {
  const resultado = [...filas];
  const presentes = new Set(resultado.map(idDe));
  for (const { item, indice } of [...quitados].sort((a, b) => a.indice - b.indice)) {
    if (presentes.has(idDe(item))) continue;
    resultado.splice(Math.min(indice, resultado.length), 0, item);
  }
  return resultado;
}

/** «Quitado: X» / «Quitados: N artículos». */
export function textoQuitado(nombres: ReadonlyArray<string>): string {
  return nombres.length === 1 ? `Quitado: ${nombres[0]}` : `Quitados: ${nombres.length} artículos`;
}

/** «1 seleccionado» / «N seleccionados» (el formato común de `seleccion-listado`). */
export { textoSeleccionados as textoSeleccion } from "@/lib/seleccion-listado";

/** Texto de la franja del pie: «precio(s)» solo si todo es de precio. */
export function textoFranjaAvisos(avisos: ReadonlyArray<{ tipo: "precio" | "stock" }>): string {
  const n = avisos.length;
  const soloPrecio = n > 0 && avisos.every((a) => a.tipo === "precio");
  if (soloPrecio) return `${n} ${n === 1 ? "precio sin aplicar" : "precios sin aplicar"}`;
  return `${n} ${n === 1 ? "cambio sin aplicar" : "cambios sin aplicar"}`;
}
