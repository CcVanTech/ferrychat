import { desc, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { digitsOnly, normalizeText } from "@/lib/search";
import { serializeContact } from "@/server/contacts";
import { getBranding } from "@/server/branding";
import { saldoPorContacto } from "@/server/contactos-saldo";
import type { ContactDto } from "@/lib/types";

/**
 * 091 — Directorio ampliado de Contactos (ciudad, origen, pedidos y saldo).
 *
 * La lista de contactos sale de UNA consulta con dos subconsultas
 * correlacionadas (ciudad de la dirección principal y conteo de pedidos que no
 * son borrador ni cancelado): no hay una consulta por contacto (sin N+1). El
 * origen (`contact.origin`) ya viaja en el DTO. El saldo pendiente por contacto
 * se calcula aparte, por lote para los ≤200 contactos de la página, reutilizando
 * `saldoPorContacto` (T2) — también con un número constante de consultas.
 */

/**
 * Búsqueda tolerante en SQL, espejo de `matchesQuery` del cliente:
 * - nombre sin acentos ni mayúsculas (`translate`, sin depender de la
 *   extensión `unaccent`, que exigiría privilegios en la BD);
 * - teléfono por DÍGITOS, para poder teclearlo como se ve ("+52 555 000…").
 */
const UNACCENT_FROM = "áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ";
const UNACCENT_TO = "aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC";

export type FiltrosDirectorio = {
  /** Texto libre (nombre o teléfono). */
  q?: string;
  /** Nombre exacto de la etapa por la que filtrar. */
  stage?: string;
  /** true = incluye archivados. */
  includeArchived?: boolean;
};

/** Contacto serializado + las columnas calculadas del directorio. */
export type ContactoDirectorio = ContactDto & {
  ciudad: string | null;
  pedidos: number;
};

export type Directorio = {
  contacts: ContactoDirectorio[];
  /** Moneda de la organización (para formatear el saldo). */
  currency: string;
};

type Db = ReturnType<typeof getDb>;

export async function listarDirectorio(
  organizationId: string,
  filtros: FiltrosDirectorio = {},
  db: Db = getDb()
): Promise<Directorio> {
  const q = filtros.q?.trim();
  const stage = filtros.stage?.trim();
  const includeArchived = filtros.includeArchived === true;

  // Etapa de cada contacto en una consulta aparte: una subconsulta
  // correlacionada aquí choca con el `id` de `lead` ("column reference id is
  // ambiguous"), y un join duplicaría contactos con más de un lead.
  const leadStages = await db
    .select({
      contactId: schema.lead.contactId,
      stageName: schema.pipelineStage.name,
      priority: schema.lead.priority,
    })
    .from(schema.lead)
    .innerJoin(
      schema.pipelineStage,
      eq(schema.pipelineStage.id, schema.lead.stageId)
    )
    .where(scoped(schema.lead.organizationId, organizationId));
  const stageByContact = new Map(
    leadStages.map((r) => [r.contactId, r.stageName])
  );
  const priorityByContact = new Map(
    leadStages.map((r) => [r.contactId, r.priority])
  );

  const qDigits = q ? digitsOnly(q) : "";
  // El patrón viaja normalizado igual que la columna, y con los comodines de
  // LIKE escapados para que un "%" tecleado no liste todo.
  const qLike = q ? normalizeText(q).replace(/[\\%_]/g, "\\$&") : "";
  const search =
    q && q.length > 0
      ? or(
          sql`lower(translate(${schema.contact.name}, ${UNACCENT_FROM}, ${UNACCENT_TO}))
              like ${`%${qLike}%`}`,
          // Un dígito suelto barrería el directorio entero: mínimo 3.
          qDigits.length >= 3
            ? sql`regexp_replace(coalesce(${schema.contact.phone}, ''), '\\D', '', 'g')
                  like ${`%${qDigits}%`}`
            : undefined
        )
      : undefined;

  // El filtro de etapa se aplica ANTES del límite: si no, un contacto de la
  // etapa buscada podría quedar fuera por el corte de 200.
  const stageContactIds = stage
    ? leadStages.filter((r) => r.stageName === stage).map((r) => r.contactId)
    : null;
  if (stageContactIds?.length === 0) {
    const { currency } = await getBranding(organizationId);
    return { contacts: [], currency };
  }

  const rows = await db
    .select({
      contact: schema.contact,
      // 091 — Ciudad de la DIRECCIÓN PRINCIPAL (índice único parcial garantiza a
      // lo sumo una). Correlacionada: una sola consulta, sin N+1. Las referencias
      // a la tabla externa van calificadas a mano (`"contact".`) porque dentro
      // de `sql` Drizzle renderiza la columna sin su tabla y en la subconsulta
      // colisionaría con la columna homónima de `contact_address`.
      ciudad: sql<string | null>`(
        select "city" from "contact_address"
        where "contact_address"."organization_id" = "contact"."organization_id"
          and "contact_address"."contact_id" = "contact"."id"
          and "contact_address"."is_primary" = true
        limit 1
      )`,
      // 091 — Pedidos que cuentan (ni borrador ni cancelado).
      pedidos: sql<number>`(
        select count(*)::int from "customer_order"
        where "customer_order"."organization_id" = "contact"."organization_id"
          and "customer_order"."contact_id" = "contact"."id"
          and "customer_order"."status" not in ('borrador', 'cancelado')
      )`,
    })
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        organizationId,
        search,
        stageContactIds ? inArray(schema.contact.id, stageContactIds) : undefined
      )
    )
    .orderBy(desc(schema.contact.updatedAt))
    .limit(200);

  const contacts = rows
    .filter((c) => includeArchived || !c.contact.archivedAt)
    .map((c) => ({
      ...serializeContact(
        c.contact,
        stageByContact.get(c.contact.id) ?? null,
        priorityByContact.get(c.contact.id) ?? null
      ),
      ciudad: c.ciudad,
      pedidos: c.pedidos,
    }));

  // Saldo pendiente por contacto, por lote (una consulta) + moneda de la org.
  const [saldo, { currency }] = await Promise.all([
    saldoPorContacto(organizationId, contacts.map((c) => c.id), db),
    getBranding(organizationId),
  ]);
  const conSaldo = contacts.map((c) => {
    const saldoMinor = saldo.get(c.id);
    return saldoMinor && saldoMinor > 0 ? { ...c, saldoMinor } : c;
  });
  return { contacts: conSaldo, currency };
}
