import { apiError } from "@/lib/api";
import { listarPromos, type ResultadoPromo } from "@/server/promos";

export async function respuestaDePromo(organizationId: string, r: ResultadoPromo, status = 200) {
  if (r === "existe") return apiError(409, "codigo_existe", "Ya existe un código con ese nombre");
  if (r === "no_existe") return apiError(404, "not_found", "Ese código ya no existe");
  if (r === "productos_invalidos") return apiError(422, "productos_invalidos", "Algún producto ya no existe");
  if (r === "familias_invalidas") return apiError(422, "familias_invalidas", "Alguna familia ya no existe");
  return Response.json({ promos: await listarPromos(organizationId) }, { status });
}
