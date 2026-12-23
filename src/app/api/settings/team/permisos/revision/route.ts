import { withAuth } from "@/lib/api";
import { confirmarRevision } from "@/server/permisos/migracion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

/** 098 — Confirmar el aviso de revisión de la migración (solo Propietario, auditado). */
export const POST = withAuth(
  conErroresDePermisos(async (session) => {
    return Response.json(await confirmarRevision(actorDeSesion(session)));
  })
);
