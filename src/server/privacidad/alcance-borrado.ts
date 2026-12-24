import { z } from "zod";

/**
 * 026/118 (opción A) — Interpreta `?contacto=` de `DELETE /api/conversations/:id`
 * sin ambigüedades. Sin parámetro o `contacto=0` es solo hilo (contrato
 * legítimo); `contacto=1` es eliminación de persona (bloqueada hasta 118).
 * Valores desconocidos, vacíos o duplicados se rechazan: nunca se degradan a
 * borrado de hilo por fallback.
 */
export type AlcanceSolicitado =
  | { ok: true; alcance: "hilo" | "contacto" }
  | { ok: false; motivo: "query_invalida" };

const valorContacto = z.enum(["0", "1"]);

export function leerAlcanceBorrado(url: string | URL): AlcanceSolicitado {
  const params = new URL(url).searchParams;
  const valores = params.getAll("contacto");
  if (valores.length > 1) return { ok: false, motivo: "query_invalida" };
  if (valores.length === 0) return { ok: true, alcance: "hilo" };
  const parsed = valorContacto.safeParse(valores[0]);
  if (!parsed.success) return { ok: false, motivo: "query_invalida" };
  return { ok: true, alcance: parsed.data === "1" ? "contacto" : "hilo" };
}
