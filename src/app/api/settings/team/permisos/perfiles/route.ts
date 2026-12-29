import { parseBody, withAuth } from "@/lib/api";
import { perfilEntradaSchema } from "@/server/permisos/entradas";
import { crearPerfil } from "@/server/permisos/gestion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

/** 098 — Crear un perfil personalizado (solo Propietario; nunca protegidos). */
export const POST = withAuth(
  conErroresDePermisos(async (session, req: Request) => {
    const body = await parseBody(req, perfilEntradaSchema);
    if (!body.ok) return body.response;
    const perfil = await crearPerfil(actorDeSesion(session), body.data);
    return Response.json({ perfil }, { status: 201 });
  })
);
