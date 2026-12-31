import { definicionDeOperacion, expandirAlcances, GRUPOS_DE_OPERACIONES } from "./operaciones";

/** «3 operaciones: Contactos, Pedidos», para las listas de llaves y apps. */
export function resumenDeAlcances(alcances: readonly string[]): string {
  const operaciones = expandirAlcances(alcances);
  if (!operaciones.length) return "Sin permisos";
  const grupos = [...new Set(operaciones.map((op) => GRUPOS_DE_OPERACIONES[definicionDeOperacion(op).grupo]))];
  return `${operaciones.length} ${operaciones.length === 1 ? "operación" : "operaciones"}: ${grupos.join(", ")}`;
}
