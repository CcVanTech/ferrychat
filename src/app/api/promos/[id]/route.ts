import { sesionPuede } from "@/server/business";
import { MENSAJE_SIN_PERMISO } from "@/lib/permisos";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { editarPromo, eliminarPromo } from "@/server/promos";
import { respuestaDePromo } from "@/server/promos-respuesta";
import { cuerpoPromo } from "../route";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
const soloAdmin = () => apiError(403, "forbidden", MENSAJE_SIN_PERMISO);

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!(await sesionPuede(session, "codigos"))) return soloAdmin();
  const parsed = await parseBody(request, cuerpoPromo);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  return respuestaDePromo(session.organizationId, await editarPromo(session.organizationId, id, parsed.data));
});

export const DELETE = withAuth(async (session, _request: Request, context: Context) => {
  if (!(await sesionPuede(session, "codigos"))) return soloAdmin();
  const { id } = await context.params;
  if (!(await eliminarPromo(session.organizationId, id))) return apiError(404, "not_found", "Ese código ya no existe");
  return respuestaDePromo(session.organizationId, "ok");
});
