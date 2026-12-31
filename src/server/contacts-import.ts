import { conConstancia, type Constancia, type Ejecutor } from "@/server/actividad/constancia";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { normalizeMx } from "@/lib/meta/client";
import { scoped } from "@/lib/db/tenant";
import type { ImportProblem, ImportRow } from "@/lib/contact-import";

/** Postgres admite ~65k parámetros por consulta; con margen de sobra. */
const CHUNK = 500;

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

export type ImportResult = {
  /** Contactos nuevos. */
  created: number;
  /** Ya existían: no se duplican ni se les cambia el nombre. */
  existing: number;
  /** A cuántos se les apagó el agente (nuevos + existentes). */
  paused: number;
  /** 133 — Existentes a los que se les cambió algún dato. */
  updated: number;
  /** 133 — Cédulas del archivo que están en más de un contacto. */
  cedulasRepetidas: number;
  omitidos: ImportProblem[];
};

/**
 * 027 — Importa contactos de WhatsApp en lote. Re-ejecutable: importar dos veces el
 * mismo archivo no duplica a nadie.
 *
 * - NO crea conversación: un hilo vacío ensuciaría la Bandeja. La pausa del
 *   agente se guarda en el contacto y la conversación la hereda al nacer.
 * - NO crea lead: una lista importada (clientes, miembros) no es un embudo, y
 *   meterla al Pipeline lo llenaría de gente que no es prospecto.
 * - A quien ya existía se le respeta el nombre: pudo editarlo el dueño.
 * - El nombre del archivo lo escribió una persona: queda como `manual`, y el
 *   nombre de perfil de WhatsApp no lo pisa cuando el importado escriba. Un
 *   renglón sin nombre entra con el teléfono como nombre y `perfil`, para que
 *   el de WhatsApp lo reemplace en cuanto exista.
 */
export async function importContacts(
  organizationId: string,
  rows: ImportRow[],
  /** `actualizar` y las cédulas solo llegan aquí de quien puede editar contactos. */
  opts: { aiPaused: boolean; actualizar?: boolean },
  que?: (resultado: ImportResult) => Constancia | null
): Promise<ImportResult> {
  return conConstancia(que, async (db) => {
  let created = 0;
  let existing = 0;
  let paused = 0;
  let updated = 0;
  const omitidos: ImportProblem[] = [];
  const vistos = new Set<string>();
  const columnas = {
    id: schema.contact.id,
    waIdentity: schema.contact.waIdentity,
    phone: schema.contact.phone,
    name: schema.contact.name,
    email: schema.contact.email,
    city: schema.contact.city,
    nationalId: schema.contact.nationalId,
    ciudadDireccion: sql<string | null>`(
      select "city" from "contact_address"
      where "contact_address"."organization_id" = "contact"."organization_id"
        and "contact_address"."contact_id" = "contact"."id"
        and "contact_address"."is_primary" = true
      limit 1
    )`,
  };

  for (const batch of chunks(rows)) {
    const phones = batch.map((r) => r.phone).filter(Boolean);
    const ids = batch.flatMap((r) => (r.id ? [r.id] : []));

    // Mismo criterio que la ingesta: alguien puede existir por identidad o por
    // teléfono (un contacto que llegó por BSUID y luego adquirió su número).
    const porTelefono = phones.length === 0 ? [] : await db
      .select(columnas)
      .from(schema.contact)
      .where(
        scoped(
          schema.contact.organizationId,
          organizationId,
          eq(schema.contact.channel, "whatsapp"),
          or(
            inArray(schema.contact.waIdentity, phones),
            inArray(schema.contact.phone, phones)
          )
        )
      );
    // 133 — Por `id`, de cualquier canal y solo de esta organización.
    const porId = new Map(ids.length === 0 ? [] : (await db
      .select(columnas)
      .from(schema.contact)
      .where(scoped(schema.contact.organizationId, organizationId, inArray(schema.contact.id, ids))))
      .map((c) => [c.id, c]));
    const porNumero = new Map<string, (typeof porTelefono)[number]>();
    for (const c of porTelefono) {
      porNumero.set(c.waIdentity, c);
      if (c.phone) porNumero.set(c.phone, c);
    }

    const existingIds: string[] = [];
    const fresh: ImportRow[] = [];
    for (const r of batch) {
      const omitir = (reason: ImportProblem["reason"]) => omitidos.push({ line: r.line ?? 0, name: r.name, reason });
      const actual = (r.id ? porId.get(r.id) : undefined) ?? (r.phone ? porNumero.get(r.phone) : undefined);
      if (!actual) {
        if (r.phone) fresh.push(r);
        else omitir("sin_telefono");
        continue;
      }
      if (vistos.has(actual.id)) {
        omitir("repetido");
        continue;
      }
      vistos.add(actual.id);
      existing += 1;
      existingIds.push(actual.id);
      if (r.id === actual.id && r.phone && actual.phone && normalizeMx(actual.phone.replace(/\D/g, "")) !== r.phone) {
        omitir("telefono_distinto");
      }
      if (!opts.actualizar) continue;
      // Una celda vacía nunca borra; el teléfono y la identidad no se tocan.
      const cambios: Partial<typeof schema.contact.$inferInsert> = {};
      const nombreActual = actual.name.replace(/\s+/g, " ").trim().slice(0, 120);
      if (r.name && r.name !== r.phone && r.name !== nombreActual) {
        cambios.name = r.name;
        cambios.nameSource = "manual";
      }
      if (r.cedula && r.cedula !== actual.nationalId) cambios.nationalId = r.cedula;
      if (r.email && r.email !== actual.email) cambios.email = r.email;
      // La que ya tiene su dirección principal no se copia al contacto.
      if (r.city && r.city !== (actual.city ?? actual.ciudadDireccion?.trim())) cambios.city = r.city;
      if (Object.keys(cambios).length === 0) continue;
      await db
        .update(schema.contact)
        .set({ ...cambios, updatedAt: new Date() })
        .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, actual.id)));
      updated += 1;
    }
    let insertedIds: string[] = [];
    if (fresh.length > 0) {
      const inserted = await db
        .insert(schema.contact)
        .values(
          fresh.map((r) => ({
            id: newId("contact"),
            organizationId,
            name: r.name,
            nameSource: r.name === r.phone ? ("perfil" as const) : ("manual" as const),
            phone: r.phone,
            waIdentity: r.phone,
            nationalId: r.cedula ?? null,
            email: r.email ?? null,
            city: r.city ?? null,
            aiPaused: opts.aiPaused,
          }))
        )
        .onConflictDoNothing({
          target: [
            schema.contact.organizationId,
            schema.contact.channel,
            schema.contact.waIdentity,
          ],
        })
        .returning({ id: schema.contact.id });
      insertedIds = inserted.map((c) => c.id);
      created += insertedIds.length;
      // Carrera con la ingesta: alguien escribió entre el SELECT y el INSERT.
      existing += fresh.length - insertedIds.length;
    }

    if (!opts.aiPaused) continue;
    paused += insertedIds.length;

    if (existingIds.length > 0) {
      await db
        .update(schema.contact)
        .set({ aiPaused: true, updatedAt: new Date() })
        .where(
          scoped(
            schema.contact.organizationId,
            organizationId,
            inArray(schema.contact.id, existingIds)
          )
        );
      paused += existingIds.length;
      await pauseConversations(organizationId, existingIds, true, db);
    }
  }

  const cedulas = [...new Set(rows.flatMap((r) => (r.cedula ? [r.cedula] : [])))];
  const repetidas = cedulas.length === 0 ? [] : await db
    .select({ cedula: schema.contact.nationalId })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId, inArray(schema.contact.nationalId, cedulas)))
    .groupBy(schema.contact.nationalId)
    .having(sql`count(*) > 1`);

  return { created, existing, paused, updated, cedulasRepetidas: repetidas.length, omitidos };
  });
}

/**
 * Lleva la pausa del contacto a su conversación real, si ya existe.
 *
 * Sin esto, apagar el agente a alguien con quien ya se está hablando no
 * tendría efecto hasta que su conversación se borrara y naciera otra.
 * Reanudar NO toca `handoff_at`: una escalada que el agente decidió se levanta
 * desde la Bandeja, donde se ve por qué ocurrió.
 */
export async function pauseConversations(
  organizationId: string,
  contactIds: string[],
  paused: boolean,
  db: Ejecutor | ReturnType<typeof getDb> = getDb()
): Promise<void> {
  if (contactIds.length === 0) return;
  await db
    .update(schema.conversation)
    .set({ aiEnabled: !paused, updatedAt: new Date() })
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        inArray(schema.conversation.contactId, contactIds),
        eq(schema.conversation.isTest, false)
      )
    );
}
