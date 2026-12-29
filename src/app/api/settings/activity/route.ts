import { apiError, withAuth } from "@/lib/api";
import { actividadQuerySchema, leerCursor } from "@/lib/actividad";
import { listarActividad } from "@/server/actividad/servicio";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";
import { conGestion } from "@/server/permisos/transaccion";

export const dynamic = "force-dynamic";

/** 124 — Actividad del negocio, solo Propietario (`auditoria.ver`, protegido). */
export const GET = withAuth(
  conErroresDePermisos(async (session, req: Request) => {
    // La guardia va antes que la validación: a quien no puede, ni el detalle del 422.
    await conGestion(actorDeSesion(session), "auditoria.ver", async () => true);
    const parsed = actividadQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!parsed.success || (parsed.data.cursor && !leerCursor(parsed.data.cursor))) {
      return apiError(422, "invalid_query", "Los parámetros de consulta no son válidos");
    }
    return Response.json(await listarActividad(session.organizationId, parsed.data), {
      headers: { "Cache-Control": "no-store" },
    });
  })
);
