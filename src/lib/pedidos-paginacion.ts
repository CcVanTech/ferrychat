/**
 * 102 — Paginación numerada de Pedidos y Envíos (servidor).
 *
 * Puro y sin React: tamaños por pantalla, huella de consulta y la referencia
 * estable que acompaña al recorrido de páginas. La referencia fija el instante
 * de corte de la primera página y la consulta normalizada: pedir otra página
 * con la misma referencia no mezcla filas insertadas después ni consultas
 * distintas. Un cursor simple no permite saltar de página; el desplazamiento
 * con corte estable sí, y el conjunto inicial no se mueve al insertar.
 */

export const PEDIDOS_POR_PAGINA = 25;
export const ENVIOS_TARJETAS_POR_PAGINA = 24;
export const ENVIOS_TABLA_POR_PAGINA = 25;
export const LIMITE_MAXIMO_LISTADO = 500;
export const REFERENCIA_TTL_MS = 30 * 60 * 1000;

/** Huella determinista de la consulta (sin página): filtros, orden y tamaño. */
export function huellaDeConsulta(
  partes: ReadonlyArray<readonly [string, string | number | boolean | null | undefined]>
): string {
  return JSON.stringify(partes.map(([clave, valor]) => [clave, valor ?? ""]));
}

type ContenidoReferencia = { v: 1; c: string; t: string; e: number };

const CORTE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(?:\d{3})?Z$/;

function corteValido(corte: string): boolean {
  if (!CORTE_RE.test(corte) || Number.isNaN(Date.parse(corte))) return false;
  // Fecha civil y hora reales (sin 30 de febrero ni hora 24); se conserva el
  // texto original con sus microsegundos para el cast de Postgres.
  const segundos = corte.slice(0, 19);
  return new Date(`${segundos}Z`).toISOString().slice(0, 19) === segundos;
}

/** Crea la referencia opaca (base64url) que viaja en la respuesta. */
export function crearReferencia({
  consulta,
  corte,
  ahora = new Date(),
  ttlMs = REFERENCIA_TTL_MS,
}: {
  consulta: string;
  corte: string;
  ahora?: Date;
  ttlMs?: number;
}): string {
  const contenido: ContenidoReferencia = {
    v: 1,
    c: consulta,
    t: corte,
    e: ahora.getTime() + ttlMs,
  };
  return Buffer.from(JSON.stringify(contenido)).toString("base64url");
}

export type LecturaDeReferencia =
  | { ok: true; corte: string }
  | { ok: false; motivo: "invalida" | "expirada" };

/** Valida forma, consulta y vigencia. Una referencia de otra consulta no vale. */
export function leerReferencia(
  token: string,
  { consulta, ahora = new Date() }: { consulta: string; ahora?: Date }
): LecturaDeReferencia {
  let contenido: unknown;
  try {
    contenido = JSON.parse(Buffer.from(token, "base64url").toString());
  } catch {
    return { ok: false, motivo: "invalida" };
  }
  if (!contenido || typeof contenido !== "object") return { ok: false, motivo: "invalida" };
  const { v, c, t, e } = contenido as Partial<ContenidoReferencia>;
  if (v !== 1 || typeof c !== "string" || typeof t !== "string" || !corteValido(t)) {
    return { ok: false, motivo: "invalida" };
  }
  if (c !== consulta) return { ok: false, motivo: "invalida" };
  if (typeof e !== "number" || !Number.isFinite(e)) return { ok: false, motivo: "invalida" };
  if (ahora.getTime() > e) return { ok: false, motivo: "expirada" };
  return { ok: true, corte: t };
}
