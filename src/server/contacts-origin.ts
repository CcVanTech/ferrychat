import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { OrigenContacto } from "@/lib/origen-contacto";

/**
 * 087 — Prellena el origen de un contacto recién creado. Nunca pisa uno ya
 * fijado (a mano o antes): solo escribe donde `origin` es NULL.
 */
export async function prellenarOrigen(organizationId: string, contactId: string, origen: OrigenContacto): Promise<void> {
  await getDb().update(schema.contact).set({ origin: origen }).where(scoped(
    schema.contact.organizationId, organizationId,
    and(eq(schema.contact.id, contactId), isNull(schema.contact.origin))
  ));
}
