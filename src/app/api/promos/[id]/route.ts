import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { editarPromo, eliminarPromo } from "@/server/promos";
import { respuestaDePromo } from "@/server/promos-respuesta";
import { cuerpoPromo } from "../route";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
const soloAdmin = () => apiError(403, "forbidden", "Solo un administrador puede cambiar los códigos");

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!canConfigure(session.role)) return soloAdmin();
  const parsed = await parseBody(request, cuerpoPromo);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  return respuestaDePromo(session.organizationId, await editarPromo(session.organizationId, id, parsed.data));
});

export const DELETE = withAuth(async (session, _request: Request, context: Context) => {
  if (!canConfigure(session.role)) return soloAdmin();
  const { id } = await context.params;
  if (!(await eliminarPromo(session.organizationId, id))) return apiError(404, "not_found", "Ese código ya no existe");
  return respuestaDePromo(session.organizationId, "ok");
});
