import { apiError, withAuth } from "@/lib/api";
import { auditoriaQuerySchema } from "@/server/permisos/entradas";
import { listarAuditoria } from "@/server/permisos/gestion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

/** 098 — Consulta paginada de la auditoría, filtrada por organización (solo Propietario). */
export const GET = withAuth(
  conErroresDePermisos(async (session, req: Request) => {
    const url = new URL(req.url);
    const parsed = auditoriaQuerySchema.safeParse({
      limite: url.searchParams.get("limite") ?? undefined,
      pagina: url.searchParams.get("pagina") ?? undefined,
    });
    if (!parsed.success) return apiError(422, "invalid_query", "Los parámetros de consulta no son válidos");
    return Response.json(await listarAuditoria(actorDeSesion(session), parsed.data));
  })
);
