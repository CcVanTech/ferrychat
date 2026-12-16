import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { agregarDireccion, extraDeContacto } from "@/server/contacts-extra";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const corto = z.string().trim().max(120).optional();
const cuerpo = z.strictObject({
  label: z.string().trim().min(1).max(60),
  street: z.string().trim().min(1).max(200),
  crossStreet: corto,
  houseNumber: corto,
  sector: corto,
  city: z.string().trim().min(1).max(120),
  reference: z.string().trim().max(300).optional(),
});

export const POST = withAuth(async (session, request: Request, context: Context) => {
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  if (!(await agregarDireccion(session.organizationId, id, parsed.data))) {
    return apiError(404, "not_found", "Contacto no encontrado");
  }
  return Response.json(await extraDeContacto(session.organizationId, id), { status: 201 });
});
