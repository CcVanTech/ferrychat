import { parseBody, withAuth } from "@/lib/api";
import { excepcionEntradaSchema, loteExcepcionesSchema } from "@/server/permisos/entradas";
import { fijarExcepcion, fijarExcepciones } from "@/server/permisos/gestion";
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

/** 123 — Guardar varias excepciones de una vez, de forma atómica (solo Propietario). */
export const POST = withAuth(
  conErroresDePermisos(async (session, req: Request, ctx: Params) => {
    const { id } = await ctx.params;
    const body = await parseBody(req, loteExcepcionesSchema);
    if (!body.ok) return body.response;
    return Response.json(await fijarExcepciones(actorDeSesion(session), id, body.data));
  })
);
