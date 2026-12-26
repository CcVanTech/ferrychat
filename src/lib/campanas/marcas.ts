/** Marcas transitorias y búsqueda de contactos. Puro: marcar no toca campañas ni audiencias. */
import type { Contacto } from "./tipos";

export function marcarVisibles(marcados: readonly string[], visibles: readonly string[]): string[] {
  return [...new Set([...marcados, ...visibles])];
}

export function desmarcarVisibles(marcados: readonly string[], visibles: readonly string[]): string[] {
  return marcados.filter((id) => !visibles.includes(id));
}

const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

/** Por nombre o ciudad (sin tildes) y por teléfono (solo cifras, con o sin espacios). */
export function coincideContacto(contacto: Contacto, busqueda: string): boolean {
  const texto = normalizar(busqueda.trim());
  if (!texto) return true;
  if (normalizar(contacto.nombre).includes(texto) || normalizar(contacto.ciudad ?? "").includes(texto)) return true;
  if (!/^[+\d\s()-]+$/.test(texto)) return false;
  const cifras = texto.replace(/\D/g, "");
  return cifras !== "" && contacto.telefono.replace(/\D/g, "").includes(cifras);
}
