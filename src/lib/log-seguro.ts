import { randomUUID } from "node:crypto";

/**
 * 087 — Registro de errores sin datos personales.
 *
 * Los errores de Drizzle/postgres llevan en su mensaje y en `params` los valores
 * de la consulta (dirección, fecha, teléfono…). Aquí solo se emite una categoría
 * segura —nombre del error y, si existe, código y restricción de Postgres— y un
 * id de correlación; nunca el mensaje bruto, los parámetros ni la `cause`.
 */

export type CategoriaDeError = { nombre: string; codigo?: string; restriccion?: string };

type Anidable = { name?: unknown; code?: unknown; constraint?: unknown; constraint_name?: unknown; cause?: unknown };

const texto = (v: unknown, max = 80): string | undefined =>
  typeof v === "string" && /^[\w.:-]+$/.test(v) ? v.slice(0, max) : undefined;

export function categoriaDeError(err: unknown): CategoriaDeError {
  const e = (typeof err === "object" && err !== null ? err : {}) as Anidable;
  // El error de Postgres suele venir envuelto (`DrizzleQueryError.cause`).
  const interno = (typeof e.cause === "object" && e.cause !== null ? e.cause : e) as Anidable;
  return {
    nombre: texto(e.name) ?? (err instanceof Error ? "Error" : typeof err),
    codigo: texto(interno.code) ?? texto(e.code),
    restriccion: texto(interno.constraint_name) ?? texto(interno.constraint),
  };
}

/** Registra la categoría segura y devuelve el id de correlación (también viaja en `X-Request-Id`). */
export function registrarErrorSeguro(prefijo: string, err: unknown): string {
  const id = randomUUID();
  const { nombre, codigo, restriccion } = categoriaDeError(err);
  console.error(`${prefijo} id=${id} error=${nombre}${codigo ? ` codigo=${codigo}` : ""}${restriccion ? ` restriccion=${restriccion}` : ""}`);
  return id;
}

/** El 500 genérico de siempre, con el id de correlación en la cabecera. */
export function respuestaInterna(id: string, crear: () => Response): Response {
  const r = crear();
  r.headers.set("x-request-id", id);
  return r;
}
