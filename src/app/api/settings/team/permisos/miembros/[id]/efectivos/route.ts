import { withAuth } from "@/lib/api";
import { vistaPreviaEfectivosDeMiembro } from "@/server/permisos/gestion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * 098 — Vista previa (prevista, informativa) de permisos efectivos de una
 * membresía. Solo Propietario; la organización sale de la sesión.
 */
export const GET = withAuth(
  conErroresDePermisos(async (session, _req: Request, ctx: Params) => {
    const { id } = await ctx.params;
    return Response.json(await vistaPreviaEfectivosDeMiembro(actorDeSesion(session), id));
  })
);
