import { eq, ne } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { effectiveSource } from "@/server/contact-source";
import type { FichaDto, PriorityValue } from "@/lib/types";

export function serializeContact(
  c: typeof schema.contact.$inferSelect,
  stageName: string | null = null,
  priority: PriorityValue | null = null,
  /** 018: si llegó por un anuncio, la fuente no capturada se deduce "anuncio". */
  llegoPorAnuncio = false,
  /** 133 — Cerrado por defecto: sin pedirlo, la forma es la de siempre. */
  extras: { datos?: boolean; cedula?: boolean } = {}
) {
  return {
    ...(extras.datos ? { email: c.email, city: c.city } : {}),
    ...(extras.cedula ? { cedula: c.nationalId } : {}),
    id: c.id,
    name: c.name,
    phone: c.phone,
    notes: c.notes,
    aiPaused: c.aiPaused,
    /** 087 — de dónde llegó el cliente; null = sin dato. */
    origin: c.origin,
    stageName,
    archivedAt: c.archivedAt?.toISOString() ?? null,
    source: effectiveSource(c.source, llegoPorAnuncio),
    priority,
    // Viaja siempre, aunque esté vacía: la pantalla necesita distinguir "aún
    // no la han llenado" de "este contacto no la trae".
    ficha: (c.ficha as FichaDto | null) ?? {},
  };
}

export async function getContactById(
  organizationId: string,
  contactId: string
) {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        organizationId,
        eq(schema.contact.id, contactId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

/** Etapa actual del lead del contacto (si existe). */
export async function getContactStage(
  organizationId: string,
  contactId: string
) {
  const db = getDb();
  const rows = await db
    .select({ stage: schema.pipelineStage, lead: schema.lead })
    .from(schema.lead)
    .innerJoin(
      schema.pipelineStage,
      eq(schema.lead.stageId, schema.pipelineStage.id)
    )
    .where(
      scoped(
        schema.lead.organizationId,
        organizationId,
        eq(schema.lead.contactId, contactId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

/** 133 — Otros contactos con la misma cédula (también archivados). Solo para quien la ve. */
export async function contactosConLaCedula(organizationId: string, cedula: string, excluirId: string) {
  return getDb()
    .select({ id: schema.contact.id, name: schema.contact.name })
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        organizationId,
        eq(schema.contact.nationalId, cedula),
        ne(schema.contact.id, excluirId)
      )
    )
    .orderBy(schema.contact.name)
    .limit(5);
}
