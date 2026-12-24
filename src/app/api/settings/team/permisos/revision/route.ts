import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { aplicarPoliticaRevisada, confirmarRevision } from "@/server/permisos/migracion";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

/** 098 — Confirmar el aviso de revisión de la migración (solo Propietario, auditado). */
export const POST = withAuth(
  conErroresDePermisos(async (session, req: Request) => {
    // Sin cuerpo solo se confirma la revisión; aplicar se pide de forma explícita.
    if ((await req.clone().text()).trim()) {
      const parsed = await parseBody(req, z.strictObject({ aplicar: z.literal(true) }));
      if (!parsed.ok) return parsed.response;
      return Response.json(await aplicarPoliticaRevisada(actorDeSesion(session)));
    }
    return Response.json(await confirmarRevision(actorDeSesion(session)));
  })
);
