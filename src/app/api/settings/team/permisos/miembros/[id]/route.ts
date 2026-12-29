import { parseBody, withAuth } from "@/lib/api";
import { asignacionEntradaSchema } from "@/server/permisos/entradas";
import { asignarPerfil } from "@/server/permisos/gestion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 098 — Asignar perfil (predefinido, personalizado o sin asignar) a una membresía. */
export const PUT = withAuth(
  conErroresDePermisos(async (session, req: Request, ctx: Params) => {
    const { id } = await ctx.params;
    const body = await parseBody(req, asignacionEntradaSchema);
    if (!body.ok) return body.response;
    return Response.json(await asignarPerfil(actorDeSesion(session), id, body.data.destino));
  })
);
