import { actorDe } from "@/server/actividad/constancia";
import { dejar } from "@/server/actividad/constancia";
import { conSesion } from "@/server/http/compartido";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { exigirPrecondicion } from "@/server/peticion-interna";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { relocateLeadsFromStage } from "@/server/leads/stage-history";
import { leerBorradoDeEtapa } from "@/server/pipeline/borrado-etapa";
import { CLAVES_TONO } from "@/lib/pipeline-colores";


type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  position: z.number().int().min(0).optional(),
  // 138 — color propio del tema; null lo quita y vuelve a la derivación.
  color: z.enum(CLAVES_TONO).nullable().optional(),
});

export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  const db = getDb();
  const updated = await db.transaction(async (tx) => {
    const filas = await tx
    .update(schema.pipelineStage)
    .set({
      ...(body.data.name !== undefined ? { name: body.data.name } : {}),
      ...(body.data.position !== undefined
        ? { position: body.data.position }
        : {}),
      ...(body.data.color !== undefined ? { color: body.data.color } : {}),
    })
    .where(
      scoped(
        schema.pipelineStage.organizationId,
        session.organizationId,
        eq(schema.pipelineStage.id, id)
      )
    )
    .returning();
    if (filas[0]) await dejar(tx, actorDe(session), session.organizationId, "etapa.editada", "etapa", id);
    return filas;
  });
  if (!updated[0]) return apiError(404, "not_found", "Etapa no encontrada");
  return Response.json({ stage: updated[0] });
});

type Resultado = { error: [status: number, code: string, message: string] } | { movidas: number };

export const DELETE = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const moveTo = url.searchParams.get("moveTo") ?? undefined;

  // 137 — Comprobar, reubicar y borrar en UNA transacción con las filas
  // tomadas: la pantalla, la API y el MCP pasan por aquí. Un rechazo no escribe.
  const despues: (() => Promise<void>)[] = [];
  const r = await getDb().transaction(async (tx): Promise<Resultado> => {
    await exigirPrecondicion(req, tx);
    const { origen, destino, tarjetas } = await leerBorradoDeEtapa(tx, session.organizationId, id, moveTo, true);
    if (!origen) return { error: [404, "not_found", "Etapa no encontrada"] };
    if (origen.kind !== "open") {
      return { error: [409, "anchor_stage", 'Las etapas ancla ("ganado" y "perdido") no se pueden eliminar'] };
    }
    const n = tarjetas.length;
    if (n > 0) {
      if (!moveTo) {
        return {
          error: [409, "stage_has_leads", "La etapa tiene tarjetas: indica ?moveTo=<etapa destino> para reasignarlas"],
        };
      }
      if (!destino || moveTo === id) return { error: [422, "invalid_move_to", "Etapa destino inválida"] };
      // Por la puerta única, un evento por lead: el embudo debe poder explicar
      // por qué treinta tarjetas cambiaron de columna el mismo minuto.
      await relocateLeadsFromStage(
        { organizationId: session.organizationId, fromStageId: id, toStageId: moveTo, actorUserId: session.userId },
        { tx, despues },
      );
    }
    const borradas = await tx
      .delete(schema.pipelineStage)
      .where(
        scoped(
          schema.pipelineStage.organizationId,
          session.organizationId,
          eq(schema.pipelineStage.id, id)
        )
      )
      .returning({ id: schema.pipelineStage.id });
    // Sin exactamente una fila no hay nada que anotar: se deshace todo.
    if (borradas.length !== 1) throw new Error("la etapa no se borró");
    await dejar(tx, actorDe(session), session.organizationId, "etapa.eliminada", "etapa", id);
    return { movidas: n };
  });
  if ("error" in r) return apiError(...r.error);
  // Tablero y atribución, ya con el cambio en firme.
  for (const efecto of despues) await efecto();
  return Response.json({ deleted: true, movedLeads: r.movidas });
});
