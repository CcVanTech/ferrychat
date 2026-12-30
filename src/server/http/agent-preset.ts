import { conSesion } from "@/server/http/compartido";
import { bloqueoModuloAgente } from "@/server/agent/http";
import { z } from "zod";
import { exigirPrecondicion } from "@/server/peticion-interna";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { ROLES, type ClaveRol } from "@/lib/agent-roles";


export const presetSchema = z.object({
  role: z.enum(Object.keys(ROLES) as [ClaveRol, ...ClaveRol[]]),
});

/**
 * 034 — Carga un rol como un bloque: rol, instrucciones, reglas de escalado y
 * herramientas. REEMPLAZA las instrucciones y las reglas de escalado (la
 * pantalla lo confirma antes). Las personas del Laboratorio salen del rol.
 */
export const POST = conSesion(async (session, req: Request) => {
  const bloqueo = await bloqueoModuloAgente(session.organizationId);
  if (bloqueo) return bloqueo;
  if (!permite(session, "agente.configurar", canConfigure(session.role))) {
    return apiError(403, "forbidden", "Solo quien administra puede cargar un rol");
  }
  const body = await parseBody(req, presetSchema);
  if (!body.ok) return body.response;
  const rol = ROLES[body.data.role];

  const updated = await getDb().transaction(async (tx) => {
    await exigirPrecondicion(req, tx);
    return tx
      .update(schema.agentProfile)
      .set({
        role: rol.clave,
        instructions: rol.instrucciones,
        escalationRules: rol.reglasDeEscalado,
        tools: [...rol.herramientas],
        updatedAt: new Date(),
      })
      .where(scoped(schema.agentProfile.organizationId, session.organizationId))
      .returning();
  });
  if (!updated[0]) return apiError(404, "not_found", "Perfil no encontrado");
  return Response.json({ ok: true, role: rol.clave });
});
