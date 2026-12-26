import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { mockGuard } from "@/lib/dev-guard";
import { apiError, parseBody } from "@/lib/api";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { publish } from "@/server/events/bus";

/**
 * Solo con `WA_MOCK_ENABLED=true` (404 fuera de pruebas): publica los eventos
 * de Pipeline y de conversación eliminada que el guion E2E necesita. No borra
 * ni modifica filas: si el guion necesita que el dato ya no exista, lo borra
 * él mismo en su base aislada. Exige sesión y busca solo en la organización
 * de quien llama.
 */
export const dynamic = "force-dynamic";

const esquema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("pipeline.retirado"),
    leadId: z.string().min(1),
    // Opcionales: permiten publicar después de que el guion borre el lead.
    contactId: z.string().min(1).optional(),
    stageId: z.string().min(1).nullable().optional(),
  }),
  z.object({
    tipo: z.literal("conversation.deleted"),
    conversationId: z.string().min(1),
    contactDeleted: z.boolean(),
  }),
]);

export async function POST(req: Request) {
  const guard = mockGuard();
  if (guard) return guard;

  let session;
  try {
    session = await requireSession();
  } catch (err) {
    if (err instanceof UnauthorizedError) return apiError(401, "unauthorized", "No autenticado");
    throw err;
  }

  const body = await parseBody(req, esquema);
  if (!body.ok) return body.response;
  const db = getDb();
  const organizacion = session.organizationId;

  if (body.data.tipo === "pipeline.retirado") {
    const filas = await db
      .select({
        id: schema.lead.id,
        stageId: schema.lead.stageId,
        contactId: schema.lead.contactId,
      })
      .from(schema.lead)
      .where(
        scoped(
          schema.lead.organizationId,
          organizacion,
          eq(schema.lead.id, body.data.leadId)
        )
      )
      .limit(1);
    let lead = filas[0];
    if (!lead && body.data.contactId) {
      // El guion pudo borrar el trato antes de avisar; se valida su contacto
      // en la organización y se publica con los ids que el guion ya conocía.
      const contacto = await db
        .select({ id: schema.contact.id })
        .from(schema.contact)
        .where(
          scoped(
            schema.contact.organizationId,
            organizacion,
            and(eq(schema.contact.id, body.data.contactId))
          )
        )
        .limit(1);
      if (contacto[0]) {
        lead = {
          id: body.data.leadId,
          stageId: body.data.stageId ?? "",
          contactId: body.data.contactId,
        };
      }
    }
    if (!lead) return apiError(404, "not_found", "Lead no encontrado");
    publish(organizacion, {
      type: "pipeline.updated",
      data: {
        leadId: lead.id,
        stageId: lead.stageId || null,
        contactId: lead.contactId,
        motivo: "retirado",
      },
    });
    return Response.json({ ok: true });
  }

  const datos = body.data as {
    tipo: "conversation.deleted";
    conversationId: string;
    contactDeleted: boolean;
  };
  const filas = await db
    .select({
      id: schema.conversation.id,
      contactId: schema.conversation.contactId,
    })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizacion,
        eq(schema.conversation.id, datos.conversationId)
      )
    )
    .limit(1);
  const conv = filas[0];
  if (!conv) return apiError(404, "not_found", "Conversación no encontrada");
  publish(organizacion, {
    type: "conversation.deleted",
    data: {
      conversationId: conv.id,
      contactId: conv.contactId,
      contactDeleted: datos.contactDeleted,
    },
  });
  return Response.json({ ok: true });
}
