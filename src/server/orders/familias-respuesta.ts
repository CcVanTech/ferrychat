import { apiError } from "@/lib/api";
import { listarFamilias, type ResultadoFamilia } from "@/server/orders/familias";

/** Respuesta común de crear, editar y eliminar: la lista ya actualizada o el motivo. */
export async function respuestaDeFamilia(organizationId: string, r: ResultadoFamilia, status = 200) {
  if (r === "existe") return apiError(409, "familia_existe", "Ya existe una con ese nombre");
  if (r === "no_existe") return apiError(404, "not_found", "Esa familia ya no existe");
  if (r === "nivel_invalido") return apiError(422, "nivel_invalido", "No se puede mover ahí");
  return Response.json({ families: await listarFamilias(organizationId) }, { status });
}
