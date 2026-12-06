import { z } from "zod";
import { apiError } from "@/lib/api";
import { IMPORT_INVENTARIO_MAX_BYTES } from "@/lib/inventario-csv";

const cuerpo = z.object({
  csv: z.string(),
  actualizarExistentes: z.boolean().default(false),
}).strict();

/** Lee `{ csv, actualizarExistentes? }` con tope de tamaño; 413 si el archivo es demasiado grande. */
export async function leerPeticionImportacion(
  request: Request
): Promise<{ ok: true; csv: string; actualizarExistentes: boolean } | { ok: false; response: Response }> {
  const largo = Number(request.headers.get("content-length") ?? 0);
  // El JSON agrega comillas y escapes: se da margen al tope del archivo.
  if (largo > IMPORT_INVENTARIO_MAX_BYTES * 2) {
    return { ok: false, response: apiError(413, "archivo_grande", "El archivo es demasiado grande (máximo 1 MB).") };
  }
  let crudo: unknown;
  try { crudo = await request.json(); } catch {
    return { ok: false, response: apiError(422, "invalid_body", "El body debe ser JSON válido") };
  }
  const parsed = cuerpo.safeParse(crudo);
  if (!parsed.success) return { ok: false, response: apiError(422, "invalid_body", "Se espera { csv, actualizarExistentes? }") };
  if (new TextEncoder().encode(parsed.data.csv).length > IMPORT_INVENTARIO_MAX_BYTES) {
    return { ok: false, response: apiError(413, "archivo_grande", "El archivo es demasiado grande (máximo 1 MB).") };
  }
  return { ok: true, ...parsed.data };
}
