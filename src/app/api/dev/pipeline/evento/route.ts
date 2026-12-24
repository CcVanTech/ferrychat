import { eq } from "drizzle-orm";
import { z } from "zod";
import { mockGuard } from "@/lib/dev-guard";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { publish } from "@/server/events/bus";

/**
 * Solo con `WA_MOCK_ENABLED=true` (404 fuera de pruebas): publica los eventos
 * de Pipeline y de conversación eliminada que el guion E2E necesita sin pasar
 * por rutas de borrado reales. Los datos son solo ids.
 */
export const dynamic = "force-dynamic";

const esquema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("pipeline.retirado"), leadId: z.string().min(1) }),
  z.object({
    tipo: z.literal("conversation.deleted"),
    conversationId: z.string().min(1),
    contactDeleted: z.boolean(),
  }),
]);

export async function POST(req: Request) {
  const guard = mockGuard();
  if (guard) return guard;
  const body = await parseBody(req, esquema);
  if (!body.ok) return body.response;
  const db = getDb();

  if (body.data.tipo === "pipeline.retirado") {
    const filas = await db
      .select({
        id: schema.lead.id,
        organizationId: schema.lead.organizationId,
        stageId: schema.lead.stageId,
        contactId: schema.lead.contactId,
      })
      .from(schema.lead)
      .where(eq(schema.lead.id, body.data.leadId))
      .limit(1);
    const lead = filas[0];
    if (!lead) return apiError(404, "not_found", "Lead no encontrado");
    // Simula el estado posterior al borrado real: el trato ya no existe.
    await db.delete(schema.lead).where(eq(schema.lead.id, lead.id));
    publish(lead.organizationId, {
      type: "pipeline.updated",
      data: {
        leadId: lead.id,
        stageId: lead.stageId,
        contactId: lead.contactId,
        motivo: "retirado",
      },
    });
    return Response.json({ ok: true });
  }

  const datos = body.data as { tipo: "conversation.deleted"; conversationId: string; contactDeleted: boolean };
  const filas = await db
    .select({
      id: schema.conversation.id,
      organizationId: schema.conversation.organizationId,
      contactId: schema.conversation.contactId,
    })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, datos.conversationId))
    .limit(1);
  const conv = filas[0];
  if (!conv) return apiError(404, "not_found", "Conversación no encontrada");
  if (datos.contactDeleted) {
    await db.delete(schema.contact).where(eq(schema.contact.id, conv.contactId));
  } else {
    await db.delete(schema.conversation).where(eq(schema.conversation.id, conv.id));
  }
  publish(conv.organizationId, {
    type: "conversation.deleted",
    data: {
      conversationId: conv.id,
      contactId: conv.contactId,
      contactDeleted: datos.contactDeleted,
    },
  });
  return Response.json({ ok: true });
}
