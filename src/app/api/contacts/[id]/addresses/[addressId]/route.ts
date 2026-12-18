import { withAuth, apiError, parseBody } from "@/lib/api";
import { camposDireccionSchema } from "@/server/contacts-direccion-schema";
import { editarDireccion, eliminarDireccion, extraDeContacto } from "@/server/contacts-extra";

type Context = { params: Promise<{ id: string; addressId: string }> };
export const dynamic = "force-dynamic";

const noExiste = () => apiError(404, "not_found", "Dirección no encontrada");

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  const parsed = await parseBody(request, camposDireccionSchema);
  if (!parsed.ok) return parsed.response;
  const { id, addressId } = await context.params;
  if (!(await editarDireccion(session.organizationId, id, addressId, parsed.data))) return noExiste();
  return Response.json(await extraDeContacto(session.organizationId, id));
});

export const DELETE = withAuth(async (session, _request: Request, context: Context) => {
  const { id, addressId } = await context.params;
  if (!(await eliminarDireccion(session.organizationId, id, addressId))) return noExiste();
  return Response.json(await extraDeContacto(session.organizationId, id));
});
