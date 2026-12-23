import { parseBody, withAuth } from "@/lib/api";
import { excepcionEntradaSchema } from "@/server/permisos/entradas";
import { fijarExcepcion } from "@/server/permisos/gestion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 098 — Fijar o retirar (`heredar`) una excepción individual (solo Propietario). */
export const PUT = withAuth(
  conErroresDePermisos(async (session, req: Request, ctx: Params) => {
    const { id } = await ctx.params;
    const body = await parseBody(req, excepcionEntradaSchema);
    if (!body.ok) return body.response;
    return Response.json(await fijarExcepcion(actorDeSesion(session), id, body.data));
  })
);
