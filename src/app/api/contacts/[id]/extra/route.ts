import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { ORIGENES } from "@/lib/direccion";
import { extraDeContacto, guardarDatos } from "@/server/contacts-extra";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const texto = z.string().trim().max(160).nullable().optional();
const cuerpo = z.strictObject({
  origin: z.enum(ORIGENES).nullable().optional(),
  taxId: texto,
  email: texto,
  city: texto,
  company: texto,
});

export const GET = withAuth(async (session, _request: Request, context: Context) => {
  const { id } = await context.params;
  const extra = await extraDeContacto(session.organizationId, id);
  return extra ? Response.json(extra) : apiError(404, "not_found", "Contacto no encontrado");
});

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  if (!(await guardarDatos(session.organizationId, id, parsed.data))) {
    return apiError(404, "not_found", "Contacto no encontrado");
  }
  return Response.json(await extraDeContacto(session.organizationId, id));
});
