import { parseBody, withAuth } from "@/lib/api";
import { perfilEntradaSchema } from "@/server/permisos/entradas";
import { borrarPerfil, editarPerfil } from "@/server/permisos/gestion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 098 — Editar nombre y permisos de un perfil personalizado (solo Propietario). */
export const PATCH = withAuth(
  conErroresDePermisos(async (session, req: Request, ctx: Params) => {
    const { id } = await ctx.params;
    const body = await parseBody(req, perfilEntradaSchema);
    if (!body.ok) return body.response;
    const perfil = await editarPerfil(actorDeSesion(session), id, body.data);
    return Response.json({ perfil });
  })
);

/** 098 — Borrar un perfil personalizado sin personas asignadas (solo Propietario). */
export const DELETE = withAuth(
  conErroresDePermisos(async (session, _req: Request, ctx: Params) => {
    const { id } = await ctx.params;
    return Response.json(await borrarPerfil(actorDeSesion(session), id));
  })
);
