import { withAuth } from "@/lib/api";
import { estadoDeEquipo } from "@/server/permisos/gestion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

/** 098 — Estado de perfiles, asignaciones y excepciones del negocio (solo Propietario). */
export const GET = withAuth(
  conErroresDePermisos(async (session) => {
    return Response.json(await estadoDeEquipo(actorDeSesion(session)));
  })
);
