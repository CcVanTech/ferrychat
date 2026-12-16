import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import type { CamposDireccion, Origen } from "@/lib/direccion";

/** Origen y direcciones guardadas de un contacto; `null` si no es del negocio. */
export async function extraDeContacto(organizationId: string, contactId: string) {
  const [contacto] = await getDb()
    .select({ origin: schema.contact.origin, createdAt: schema.contact.createdAt })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
    .limit(1);
  if (!contacto) return null;
  const a = schema.contactAddress;
  const addresses = await getDb()
    .select({
      id: a.id, label: a.label, street: a.street, crossStreet: a.crossStreet,
      houseNumber: a.houseNumber, sector: a.sector, city: a.city, reference: a.reference,
    })
    .from(a)
    .where(scoped(a.organizationId, organizationId, eq(a.contactId, contactId)))
    .orderBy(asc(a.createdAt), asc(a.id));
  return { ...contacto, addresses };
}

export async function guardarOrigen(organizationId: string, contactId: string, origin: Origen | null) {
  const filas = await getDb()
    .update(schema.contact)
    .set({ origin })
    .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
    .returning({ id: schema.contact.id });
  return filas.length > 0;
}

export async function agregarDireccion(organizationId: string, contactId: string, campos: CamposDireccion) {
  if (!(await extraDeContacto(organizationId, contactId))) return false;
  await getDb().insert(schema.contactAddress).values({
    ...campos, id: newId("contactAddress"), organizationId, contactId,
  });
  return true;
}
