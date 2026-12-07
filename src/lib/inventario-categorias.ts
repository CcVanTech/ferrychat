/**
 * 081 — Reglas puras de las categorías del catálogo. Una sola función calcula
 * la llave de unicidad (`name_key`): la usan el servicio y las pruebas.
 */

export const NOMBRE_CATEGORIA_MAX = 60;

/** NFD sin marcas, minúsculas, espacios colapsados y recortados. */
export function normalizarNombreCategoria(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export type NombreCategoriaValidado =
  | { ok: true; name: string; nameKey: string }
  | { ok: false; message: string };

/** Recorta y valida el nombre (1–60 caracteres, con contenido). */
export function validarNombreCategoria(entrada: string): NombreCategoriaValidado {
  const name = entrada.replace(/\s+/g, " ").trim();
  if (name.length === 0) return { ok: false, message: "Escribe un nombre para la categoría" };
  if ([...name].length > NOMBRE_CATEGORIA_MAX) {
    return { ok: false, message: `El nombre admite hasta ${NOMBRE_CATEGORIA_MAX} caracteres` };
  }
  return { ok: true, name, nameKey: normalizarNombreCategoria(name) };
}
