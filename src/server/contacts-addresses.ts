import { and, asc, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { claveDeDireccion } from "@/lib/pedidos-entrega";

/**
 * 087 — Direcciones de entrega de un contacto. Todo pasa por `scoped()` y por el
 * contacto: una dirección ajena (otra organización u otro contacto) no existe
 * para quien pregunta. Una sola principal por contacto (índice único parcial):
 * la primera que se crea lo es; si se elimina la principal NO se promueve otra
 * sola (la persona elige).
 */

const texto = (max: number) => z.string().trim().max(max);
/** Vacío = sin dato (NULL); el campo opcional no obliga a escribir nada. */
const opcional = (max: number) => texto(max).transform((v) => (v.length ? v : null)).nullable();

export const direccionCrearSchema = z.object({
  label: opcional(60).optional(),
  street: texto(200).min(1, "La calle y número son obligatorios"),
  city: opcional(100).optional(),
  sector: opcional(100).optional(),
  reference: opcional(300).optional(),
  isPrimary: z.boolean().optional(),
}).strict();

export const direccionEditarSchema = z.object({
  label: opcional(60).optional(),
  street: texto(200).min(1, "La calle y número son obligatorios").optional(),
  city: opcional(100).optional(),
  sector: opcional(100).optional(),
  reference: opcional(300).optional(),
  isPrimary: z.literal(true).optional(),
}).strict().refine((v) => Object.values(v).some((x) => x !== undefined), {
  message: "Indica al menos un campo a editar",
});

export type DireccionCrear = z.infer<typeof direccionCrearSchema>;
export type DireccionEditar = z.infer<typeof direccionEditarSchema>;

export type DireccionDto = {
  id: string; label: string | null; street: string; city: string | null;
  sector: string | null; reference: string | null; isPrimary: boolean;
};

const aDto = (d: typeof schema.contactAddress.$inferSelect): DireccionDto => ({
  id: d.id, label: d.label, street: d.street, city: d.city,
  sector: d.sector, reference: d.reference, isPrimary: d.isPrimary,
});

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Bloquea la fila del contacto: serializa las altas/cambios de principal de un mismo contacto. */
async function bloquearContacto(tx: Tx, organizationId: string, contactId: string): Promise<boolean> {
  const [fila] = await tx.select({ id: schema.contact.id }).from(schema.contact).where(scoped(
    schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)
  )).limit(1).for("update");
  return !!fila;
}

/** La principal primero y luego por antigüedad. `null` si el contacto no existe en la organización. */
export async function listarDirecciones(organizationId: string, contactId: string): Promise<DireccionDto[] | null> {
  const db = getDb();
  const [contacto] = await db.select({ id: schema.contact.id }).from(schema.contact).where(scoped(
    schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)
  )).limit(1);
  if (!contacto) return null;
  const filas = await db.select().from(schema.contactAddress).where(scoped(
    schema.contactAddress.organizationId, organizationId, eq(schema.contactAddress.contactId, contactId)
  )).orderBy(desc(schema.contactAddress.isPrimary), asc(schema.contactAddress.createdAt), asc(schema.contactAddress.id));
  return filas.map(aDto);
}

/**
 * Alta idempotente: si el contacto ya tiene una dirección con los mismos datos
 * normalizados (`claveDeDireccion`), devuelve ESA (`creada: false`) en lugar de
 * crear otra; así un reintento tras un corte no duplica. La reconocida no cambia
 * (ni el alias ni la principal). La ruta responde 201 si se creó y 200 si ya existía.
 */
export async function crearDireccion(
  organizationId: string, contactId: string, datos: DireccionCrear
): Promise<{ direccion: DireccionDto; creada: boolean } | null> {
  return getDb().transaction(async (tx) => {
    if (!(await bloquearContacto(tx, organizationId, contactId))) return null;
    const existentes = await tx.select().from(schema.contactAddress).where(scoped(
      schema.contactAddress.organizationId, organizationId, eq(schema.contactAddress.contactId, contactId)
    ));
    const clave = claveDeDireccion(datos);
    const igual = existentes.find((d) => claveDeDireccion(d) === clave);
    if (igual) return { direccion: aDto(igual), creada: false };
    const principal = existentes.length === 0 || datos.isPrimary === true;
    if (principal && existentes.some((d) => d.isPrimary)) {
      await tx.update(schema.contactAddress).set({ isPrimary: false, updatedAt: new Date() }).where(scoped(
        schema.contactAddress.organizationId, organizationId,
        and(eq(schema.contactAddress.contactId, contactId), eq(schema.contactAddress.isPrimary, true))
      ));
    }
    const [fila] = await tx.insert(schema.contactAddress).values({
      id: newId("contactAddress"), organizationId, contactId,
      label: datos.label ?? null, street: datos.street, city: datos.city ?? null,
      sector: datos.sector ?? null, reference: datos.reference ?? null, isPrimary: principal,
    }).returning();
    return { direccion: aDto(fila!), creada: true };
  });
}

export async function editarDireccion(
  organizationId: string, contactId: string, addressId: string, datos: DireccionEditar
): Promise<DireccionDto | null> {
  return getDb().transaction(async (tx) => {
    if (!(await bloquearContacto(tx, organizationId, contactId))) return null;
    const donde = scoped(
      schema.contactAddress.organizationId, organizationId,
      and(eq(schema.contactAddress.contactId, contactId), eq(schema.contactAddress.id, addressId))
    );
    const [actual] = await tx.select().from(schema.contactAddress).where(donde).limit(1);
    if (!actual) return null;
    if (datos.isPrimary === true && !actual.isPrimary) {
      // Primero se libera la actual: el índice único parcial no admite dos a la vez.
      await tx.update(schema.contactAddress).set({ isPrimary: false, updatedAt: new Date() }).where(scoped(
        schema.contactAddress.organizationId, organizationId,
        and(eq(schema.contactAddress.contactId, contactId), eq(schema.contactAddress.isPrimary, true),
          ne(schema.contactAddress.id, addressId))
      ));
    }
    const { isPrimary, ...campos } = datos;
    const [fila] = await tx.update(schema.contactAddress).set({
      ...campos, ...(isPrimary === true ? { isPrimary: true } : {}), updatedAt: new Date(),
    }).where(donde).returning();
    return fila ? aDto(fila) : null;
  });
}

/** Elimina la dirección. Los pedidos conservan su copia de texto (`delivery_address_id` pasa a NULL). */
export async function eliminarDireccion(organizationId: string, contactId: string, addressId: string): Promise<boolean> {
  const borradas = await getDb().delete(schema.contactAddress).where(scoped(
    schema.contactAddress.organizationId, organizationId,
    and(eq(schema.contactAddress.contactId, contactId), eq(schema.contactAddress.id, addressId))
  )).returning({ id: schema.contactAddress.id });
  return borradas.length > 0;
}
