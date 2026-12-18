import { withAuth, apiError, parseBody } from "@/lib/api";
import { camposDireccionSchema } from "@/server/contacts-direccion-schema";
import { agregarDireccion, extraDeContacto } from "@/server/contacts-extra";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, request: Request, context: Context) => {
  const parsed = await parseBody(request, camposDireccionSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  if (!(await agregarDireccion(session.organizationId, id, parsed.data))) {
    return apiError(404, "not_found", "Contacto no encontrado");
  }
  return Response.json(await extraDeContacto(session.organizationId, id), { status: 201 });
});
