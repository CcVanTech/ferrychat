import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { ORIGENES } from "@/lib/direccion";
import { extraDeContacto, guardarOrigen } from "@/server/contacts-extra";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const cuerpo = z.strictObject({ origin: z.enum(ORIGENES).nullable() });

export const GET = withAuth(async (session, _request: Request, context: Context) => {
  const { id } = await context.params;
  const extra = await extraDeContacto(session.organizationId, id);
  return extra ? Response.json(extra) : apiError(404, "not_found", "Contacto no encontrado");
});

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  if (!(await guardarOrigen(session.organizationId, id, parsed.data.origin))) {
    return apiError(404, "not_found", "Contacto no encontrado");
  }
  return Response.json(await extraDeContacto(session.organizationId, id));
});
