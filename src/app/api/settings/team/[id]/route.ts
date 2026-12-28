import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { rechazoDeOtroOrigen } from "@/server/http/origen";
import { cobrosPendientesDe, quitarDelEquipo } from "@/server/permisos/cuentas";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const quitarSchema = z.object({
  cobrosVistos: z.number().int().min(0),
  nuevoResponsableId: z.string().min(1).max(80).nullable(),
});

/** 129 — Cuántos cobros pendientes tiene a su cargo (solo Propietario). */
export const GET = withAuth(conErroresDePermisos(async (session, _req: Request, ctx: Ctx) => {
  return Response.json(await cobrosPendientesDe(actorDeSesion(session), (await ctx.params).id));
}));

/** 129 — Quitar del equipo (solo Propietario). */
export const DELETE = withAuth(conErroresDePermisos(async (session, req: Request, ctx: Ctx) => {
  const ajeno = rechazoDeOtroOrigen(req);
  if (ajeno) return ajeno;
  const body = await parseBody(req, quitarSchema);
  if (!body.ok) return body.response;
  return Response.json(await quitarDelEquipo(actorDeSesion(session), (await ctx.params).id, body.data));
}));
