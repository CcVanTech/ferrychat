import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  consentimientoVigente, ESTADOS_EVENTO_CONSENTIMIENTO, ORIGENES_CONSENTIMIENTO,
  type HistorialConsentimiento,
} from "@/lib/consentimiento";

const eventos = schema.contactConsentEvent;
const contacto = schema.contact;

export const registroConsentimientoSchema = z.strictObject({
  estado: z.enum(ESTADOS_EVENTO_CONSENTIMIENTO),
  origen: z.enum(ORIGENES_CONSENTIMIENTO),
  ocurridoEn: z.iso.datetime({ offset: true }).transform((iso) => new Date(iso)),
  nota: z.string().trim().max(240).optional().transform((nota) => nota || null),
  clave: z.uuid().transform((clave) => clave.toLowerCase()),
});

function porContacto(organizacionId: string, contactoId: string) {
  return scoped(contacto.organizationId, organizacionId, eq(contacto.id, contactoId));
}

function eventosDelContacto(organizacionId: string, contactoId: string) {
  return scoped(eventos.organizationId, organizacionId, eq(eventos.contactId, contactoId));
}

export async function leerConsentimiento(organizacionId: string, contactoId: string): Promise<HistorialConsentimiento | null> {
  const db = getDb();
  const [existe] = await db.select({ id: contacto.id }).from(contacto).where(porContacto(organizacionId, contactoId));
  if (!existe) return null;

  const filas = await db.select({
    id: eventos.id,
    estado: eventos.estado,
    origen: eventos.origen,
    nota: eventos.nota,
    ocurridoEn: eventos.ocurridoEn,
    registradoEn: eventos.registradoEn,
    autor: schema.user.name,
  }).from(eventos)
    .leftJoin(schema.user, eq(schema.user.id, eventos.registradoPor))
    .where(eventosDelContacto(organizacionId, contactoId))
    .orderBy(desc(eventos.ocurridoEn), desc(eventos.registradoEn), desc(eventos.id));

  return {
    estado: consentimientoVigente(filas, new Date()),
    eventos: filas.map((fila) => ({
      ...fila,
      ocurridoEn: fila.ocurridoEn.toISOString(),
      registradoEn: fila.registradoEn.toISOString(),
    })),
  };
}

/** Solo responde por consentimiento; no evalúa ventana, frecuencia ni otros requisitos de envío. */
export async function permitePromociones(organizacionId: string, contactoId: string, ahora = new Date()): Promise<boolean> {
  const hechos = await getDb().select({ estado: eventos.estado, ocurridoEn: eventos.ocurridoEn })
    .from(eventos).where(eventosDelContacto(organizacionId, contactoId));
  return consentimientoVigente(hechos, ahora) === "otorgado";
}

export async function registrarConsentimiento(
  organizacionId: string,
  contactoId: string,
  autorId: string,
  datos: z.output<typeof registroConsentimientoSchema>,
  ahora = new Date(),
) {
  const instante = datos.ocurridoEn.getTime();
  if (!Number.isFinite(instante) || instante > ahora.getTime()) return { resultado: "fecha_invalida" } as const;

  return getDb().transaction(async (tx) => {
    // La cascada del borrado existente no puede intercalarse con el alta.
    const [existe] = await tx.select({ id: contacto.id }).from(contacto)
      .where(porContacto(organizacionId, contactoId)).for("key share");
    if (!existe) return { resultado: "no_encontrado" } as const;

    const [nuevo] = await tx.insert(eventos).values({
      ...datos, id: newId("consentimientoContacto"), organizationId: organizacionId, contactId: contactoId,
      registradoPor: autorId, registradoEn: ahora,
    }).onConflictDoNothing({ target: [eventos.organizationId, eventos.contactId, eventos.clave] })
      .returning({ id: eventos.id });
    if (nuevo) return { resultado: "creado", id: nuevo.id } as const;

    const [previo] = await tx.select().from(eventos).where(scoped(
      eventos.organizationId, organizacionId, eq(eventos.contactId, contactoId), eq(eventos.clave, datos.clave),
    ));
    if (!previo) throw new Error("No se encontró el registro de consentimiento en conflicto");
    if (previo.registradoPor !== autorId || previo.estado !== datos.estado || previo.origen !== datos.origen ||
        previo.nota !== datos.nota || previo.ocurridoEn.getTime() !== instante) {
      return { resultado: "clave_en_uso" } as const;
    }
    return { resultado: "repetido", id: previo.id } as const;
  });
}
