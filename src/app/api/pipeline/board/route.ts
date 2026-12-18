import { and, asc, desc, eq, isNotNull, ne } from "drizzle-orm";
import { withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { getBranding } from "@/server/branding";

export const dynamic = "force-dynamic";

/** Datos completos del kanban: etapas ordenadas + tarjetas con su contacto. */
export const GET = withAuth(async (session) => {
  const db = getDb();

  const stages = await db
    .select()
    .from(schema.pipelineStage)
    .where(scoped(schema.pipelineStage.organizationId, session.organizationId))
    .orderBy(asc(schema.pipelineStage.position));

  const leads = await db
    .select({
      lead: schema.lead,
      contact: schema.contact,
      conversationId: schema.conversation.id,
    })
    .from(schema.lead)
    .innerJoin(schema.contact, eq(schema.lead.contactId, schema.contact.id))
    .leftJoin(
      schema.conversation,
      and(
        eq(schema.conversation.contactId, schema.contact.id),
        eq(schema.conversation.isTest, false)
      )
    )
    .where(scoped(schema.lead.organizationId, session.organizationId))
    .orderBy(asc(schema.lead.position));

  // Código de descuento del último pedido vigente de cada contacto (chip de la tarjeta).
  const codigos = await db
    .select({ contactId: schema.customerOrder.contactId, code: schema.customerOrder.promoCode })
    .from(schema.customerOrder)
    .where(scoped(schema.customerOrder.organizationId, session.organizationId, isNotNull(schema.customerOrder.promoCode), ne(schema.customerOrder.status, "cancelado")))
    .orderBy(desc(schema.customerOrder.createdAt));
  const codigoDe = new Map<string, string>();
  for (const c of codigos) if (c.code && !codigoDe.has(c.contactId)) codigoDe.set(c.contactId, c.code);

  // La moneda del negocio viaja con el tablero: el cliente suma sus columnas y
  // necesita saber cuál es la única sumable, sin adivinarla ni pedirla aparte.
  const { currency } = await getBranding(session.organizationId);

  return Response.json({
    currency,
    stages: stages.map((s) => ({
      id: s.id,
      name: s.name,
      position: s.position,
      kind: s.kind,
    })),
    leads: leads.map((r) => ({
      id: r.lead.id,
      stageId: r.lead.stageId,
      position: r.lead.position,
      lastActivityAt: r.lead.lastActivityAt?.toISOString() ?? null,
      amountCents: r.lead.amountCents,
      currency: r.lead.currency,
      priority: r.lead.priority,
      contact: {
        id: r.contact.id,
        name: r.contact.name,
        phone: r.contact.phone,
        origin: r.contact.origin,
      },
      promoCode: codigoDe.get(r.contact.id) ?? null,
      conversationId: r.conversationId,
    })),
  });
});
