import { asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import type { CamposDireccion, Origen } from "@/lib/direccion";

/** Origen y direcciones guardadas de un contacto; `null` si no es del negocio. */
export async function extraDeContacto(organizationId: string, contactId: string) {
  const [contacto] = await getDb()
    .select({
      origin: schema.contact.origin, createdAt: schema.contact.createdAt, taxId: schema.contact.taxId,
      email: schema.contact.email, city: schema.contact.city, company: schema.contact.company,
    })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
    .limit(1);
  if (!contacto) return null;
  const a = schema.contactAddress;
  const addresses = await getDb()
    .select({
      id: a.id, label: a.label, street: a.street, crossStreet: a.crossStreet,
      houseNumber: a.houseNumber, sector: a.sector, city: a.city, province: a.province,
      reference: a.reference, isPrimary: a.isPrimary,
    })
    .from(a)
    .where(scoped(a.organizationId, organizationId, eq(a.contactId, contactId)))
    .orderBy(desc(a.isPrimary), asc(a.createdAt), asc(a.id));
  return { ...contacto, addresses };
}

type DatosContacto = {
  origin?: Origen | null; taxId?: string | null; email?: string | null; city?: string | null; company?: string | null;
};

export async function guardarDatos(organizationId: string, contactId: string, datos: DatosContacto) {
  const cambios = Object.fromEntries(
    Object.entries(datos).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v || null])
  );
  const filas = await getDb()
    .update(schema.contact)
    .set({ ...cambios, updatedAt: new Date() })
    .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
    .returning({ id: schema.contact.id });
  return filas.length > 0;
}

const deContacto = (organizationId: string, contactId: string, addressId?: string) => {
  const a = schema.contactAddress;
  return scoped(a.organizationId, organizationId, eq(a.contactId, contactId), addressId ? eq(a.id, addressId) : undefined);
};

/** Solo una dirección es la principal. */
async function quitarPrincipal(organizationId: string, contactId: string) {
  await getDb().update(schema.contactAddress).set({ isPrimary: false }).where(deContacto(organizationId, contactId));
}

export async function agregarDireccion(organizationId: string, contactId: string, campos: CamposDireccion) {
  const actual = await extraDeContacto(organizationId, contactId);
  if (!actual) return false;
  if (campos.isPrimary) await quitarPrincipal(organizationId, contactId);
  await getDb().insert(schema.contactAddress).values({
    ...campos, isPrimary: campos.isPrimary || actual.addresses.length === 0,
    id: newId("contactAddress"), organizationId, contactId,
  });
  return true;
}

export async function editarDireccion(organizationId: string, contactId: string, addressId: string, campos: CamposDireccion) {
  if (campos.isPrimary) await quitarPrincipal(organizationId, contactId);
  const vacio = { crossStreet: null, houseNumber: null, sector: null, province: null, reference: null };
  const filas = await getDb().update(schema.contactAddress).set({ ...vacio, ...campos })
    .where(deContacto(organizationId, contactId, addressId))
    .returning({ id: schema.contactAddress.id });
  return filas.length > 0;
}

export async function eliminarDireccion(organizationId: string, contactId: string, addressId: string) {
  const filas = await getDb().delete(schema.contactAddress)
    .where(deContacto(organizationId, contactId, addressId))
    .returning({ id: schema.contactAddress.id });
  return filas.length > 0;
}
