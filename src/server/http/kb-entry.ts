import { actorDe } from "@/server/actividad/constancia";
import { dejar } from "@/server/actividad/constancia";
import { conSesion } from "@/server/http/compartido";
import { bloqueoModuloAgente } from "@/server/agent/http";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { exigirPrecondicion } from "@/server/peticion-interna";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";


type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  question: z.string().trim().min(1).max(500).optional(),
  answer: z.string().trim().min(1).max(4000).optional(),
  content: z.string().trim().min(1).max(8000).optional(),
});

export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  const bloqueo = await bloqueoModuloAgente(session.organizationId);
  if (bloqueo) return bloqueo;
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  const db = getDb();
  const updated = await db.transaction(async (tx) => {
    const filas = await tx
    .update(schema.kbEntry)
    .set({ ...body.data, updatedAt: new Date() })
    .where(
      scoped(
        schema.kbEntry.organizationId,
        session.organizationId,
        eq(schema.kbEntry.id, id)
      )
    )
    .returning();
    if (filas[0]) await dejar(tx, actorDe(session), session.organizationId, "conocimiento.editado", "conocimiento", id);
    return filas;
  });
  if (!updated[0]) return apiError(404, "not_found", "Entrada no encontrada");
  return Response.json({ entry: updated[0] });
});

export const DELETE = conSesion(async (session, req: Request, ctx: Params) => {
  const bloqueo = await bloqueoModuloAgente(session.organizationId);
  if (bloqueo) return bloqueo;
  const { id } = await ctx.params;
  const db = getDb();
  const deleted = await db.transaction(async (tx) => {
    await exigirPrecondicion(req, tx);
    const filas = await tx
    .delete(schema.kbEntry)
    .where(
      scoped(
        schema.kbEntry.organizationId,
        session.organizationId,
        eq(schema.kbEntry.id, id)
      )
    )
    .returning();
    if (filas[0]) await dejar(tx, actorDe(session), session.organizationId, "conocimiento.eliminado", "conocimiento", id);
    return filas;
  });
  if (!deleted[0]) return apiError(404, "not_found", "Entrada no encontrada");
  return Response.json({ deleted: true });
});
