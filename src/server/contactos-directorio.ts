import { desc, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { digitsOnly, normalizeText } from "@/lib/search";
import { ESTADOS_CON_COBRO } from "@/lib/cobro";
import { serializeContact } from "@/server/contacts";
import { buscaPorCedula } from "@/lib/datos-contacto";
import { getBranding } from "@/server/branding";
import { saldoPorContacto } from "@/server/contactos-saldo";
import {
  CONTACTOS_LIMITE_HISTORICO,
  CONTACTOS_POR_PAGINA,
  normalizarPrioridades,
  paginaDeContactos,
  type PrioridadFiltro,
} from "@/lib/contactos-paginacion";
import type { ContactDto } from "@/lib/types";

/**
 * 091 / 119 — Directorio ampliado de Contactos (ciudad, origen, pedidos y saldo).
 *
 * La lista sale de una consulta con subconsultas escalares (ciudad de la
 * dirección principal, conteo de pedidos no borrador/cancelado y el lead
 * elegido): sin consultas por contacto. El saldo pendiente se calcula aparte
 * por lote con `saldoPorContacto` (también número constante de consultas).
 *
 * REGLA CON VARIOS LEADS: el esquema tiene a lo sumo un lead por contacto
 * (`lead_contact_uq`). Si una base antigua o una prueba tuviera varios, gana
 * el de `updated_at` más reciente y, a igualdad, el `id` mayor; es la fila
 * que el mapa anterior dejaba por última. Nunca duplica una fila del listado.
 *
 * ORDEN: prioridad `alta`, `media`, `baja`, sin prioridad; después
 * `updated_at` descendente y `id` ascendente para desempatar. Se aplica en
 * SQL sobre TODOS los contactos antes de cortar la página. El modo histórico
 * (sin `pagina`) conserva su orden `updated_at` descendente y su tope de 200.
 */

const UNACCENT_FROM = "áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ";
const UNACCENT_TO = "aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC";

export type FiltrosDirectorio = {
  q?: string;
  stage?: string;
  /** Si viene, true = incluye archivados (la pantalla lo pide). */
  includeArchived?: boolean;
  /** 119 — prioridades filtradas (Alta/Media/Baja/sin prioridad). */
  priority?: readonly PrioridadFiltro[];
  /** 119 — solo contactos con al menos un pedido con saldo (regla de Pedidos). */
  conSaldo?: boolean;
  /** 119 — false omite el importe de saldo (sin permiso para verlo). */
  incluirSaldo?: boolean;
  /** 133 — Correo y ciudad del contacto; false por defecto. */
  incluirDatos?: boolean;
  /** 137 — false deja `ciudad` en null (credenciales). */
  incluirCiudad?: boolean;
  /** 133 — Cédula en la respuesta; false por defecto. */
  incluirCedula?: boolean;
  /** 133 — `q` también busca por cédula (solo quien la ve). */
  buscarCedula?: boolean;
};

export type FiltrosDirectorioPagina = FiltrosDirectorio & {
  /** 119 — modo página (1-based). Sin `pagina`, modo histórico de 200. */
  pagina: number;
  /** 119 — tamaño de página; por defecto 25. */
  limite?: number;
  /** 137 — orden por actividad reciente en vez de por prioridad. */
  recientes?: boolean;
};

export type ContactoDirectorio = ContactDto & {
  ciudad: string | null;
  pedidos: number;
};

export type Directorio = {
  contacts: ContactoDirectorio[];
  currency: string;
};

export type DirectorioPagina = Directorio & {
  total: number;
  totalGeneral: number;
  pagina: number;
  paginas: number;
  desde: number;
  hasta: number;
};

type Db = ReturnType<typeof getDb>;

/** Lead elegido del contacto (regla documentada arriba). SQL calificado a mano. */
const LEAD_PRIORIDAD = sql`(
  select l."priority" from "lead" l
  where l."organization_id" = "contact"."organization_id"
    and l."contact_id" = "contact"."id"
  order by l."updated_at" desc, l."id" desc
  limit 1
)`;

const LEAD_ETAPA = sql`(
  select s."name" from "lead" l
  inner join "pipeline_stage" s on s."id" = l."stage_id"
  where l."organization_id" = "contact"."organization_id"
    and l."contact_id" = "contact"."id"
  order by l."updated_at" desc, l."id" desc
  limit 1
)`;

/** Misma regla que `pedidoConSaldo` de Pedidos, correlacionada al contacto. */
const CONTACTO_CON_SALDO = sql`exists (
  select 1 from "customer_order" o
  where o."organization_id" = "contact"."organization_id"
    and o."contact_id" = "contact"."id"
    and o."status" in (${sql.join(ESTADOS_CON_COBRO.map((s) => sql`${s}`), sql`, `)})
    and o."total_minor" > coalesce((
      select sum(p."amount_minor") from "order_payment" p
      where p."organization_id" = o."organization_id"
        and p."order_id" = o."id"
        and p."voided_at" is null
    ), 0)
)`;

const ORDEN_PRIORIDAD = sql`case ${LEAD_PRIORIDAD}
  when 'alta' then 0 when 'media' then 1 when 'baja' then 2 else 3 end`;

function condicionBusqueda(q: string | undefined, porCedula = false) {
  if (!q) return undefined;
  const qDigits = digitsOnly(q);
  const qLike = normalizeText(q).replace(/[\\%_]/g, "\\$&");
  return or(
    sql`lower(translate(${schema.contact.name}, ${UNACCENT_FROM}, ${UNACCENT_TO})) like ${`%${qLike}%`}`,
    qDigits.length >= 3
      ? sql`regexp_replace(coalesce(${schema.contact.phone}, ''), '\\D', '', 'g') like ${`%${qDigits}%`}`
      : undefined,
    porCedula && buscaPorCedula(q)
      ? sql`${schema.contact.nationalId} like ${`%${qDigits}%`}`
      : undefined
  );
}

function condicionesDeFiltro(organizationId: string, filtros: FiltrosDirectorio) {
  const q = filtros.q?.trim();
  const stage = filtros.stage?.trim();
  const prioridades = normalizarPrioridades(filtros.priority ?? []);
  const condiciones = [
    condicionBusqueda(q || undefined, filtros.buscarCedula),
    stage ? sql`${LEAD_ETAPA} = ${stage}` : undefined,
    prioridades.length
      ? or(...prioridades.map((p) => p === "ninguna"
        ? sql`${LEAD_PRIORIDAD} is null`
        : sql`${LEAD_PRIORIDAD} = ${p}`))
      : undefined,
    filtros.conSaldo ? CONTACTO_CON_SALDO : undefined,
  ];
  return scoped(schema.contact.organizationId, organizationId, ...condiciones);
}

function condicionArchivado(incluirArchivados: boolean) {
  return incluirArchivados ? undefined : sql`${schema.contact.archivedAt} is null`;
}

const CIUDAD_DE_DIRECCION = sql<string | null>`(
  select "city" from "contact_address"
  where "contact_address"."organization_id" = "contact"."organization_id"
    and "contact_address"."contact_id" = "contact"."id"
    and "contact_address"."is_primary" = true
  limit 1
)`;

function filaSeleccionada() {
  return {
    contact: schema.contact,
    ciudad: CIUDAD_DE_DIRECCION,
    pedidos: sql<number>`(
      select count(*)::int from "customer_order"
      where "customer_order"."organization_id" = "contact"."organization_id"
        and "customer_order"."contact_id" = "contact"."id"
        and "customer_order"."status" not in ('borrador', 'cancelado')
    )`,
    stageName: sql<string | null>`${LEAD_ETAPA}`,
    priority: sql<"alta" | "media" | "baja" | null>`${LEAD_PRIORIDAD}`,
  };
}

async function armarContactos(
  organizationId: string,
  filas: Array<{
    contact: typeof schema.contact.$inferSelect;
    ciudad: string | null;
    pedidos: number;
    stageName: string | null;
    priority: "alta" | "media" | "baja" | null;
  }>,
  incluirSaldo: boolean,
  db: Db,
  extras: { datos?: boolean; cedula?: boolean; ciudad?: boolean }
): Promise<ContactoDirectorio[]> {
  const contacts = filas.map((c) => ({
    ...serializeContact(c.contact, c.stageName ?? null, c.priority ?? null, false, extras),
    ciudad: extras.ciudad === false ? null : c.ciudad,
    pedidos: c.pedidos,
  }));
  if (!incluirSaldo) return contacts;
  const saldo = await saldoPorContacto(organizationId, contacts.map((c) => c.id), db);
  return contacts.map((c) => {
    const saldoMinor = saldo.get(c.id);
    return saldoMinor && saldoMinor > 0 ? { ...c, saldoMinor } : c;
  });
}

export async function listarDirectorio(
  organizationId: string,
  filtros: FiltrosDirectorioPagina,
  db?: Db
): Promise<DirectorioPagina>;
export async function listarDirectorio(
  organizationId: string,
  filtros?: FiltrosDirectorio,
  db?: Db
): Promise<Directorio>;
export async function listarDirectorio(
  organizationId: string,
  filtros: FiltrosDirectorio | FiltrosDirectorioPagina = {},
  db?: Db
): Promise<Directorio | DirectorioPagina> {
  const baseDb = db ?? getDb();
  const incluirSaldo = filtros.incluirSaldo !== false;
  const extras = {
    datos: filtros.incluirDatos === true, cedula: filtros.incluirCedula === true,
    ciudad: filtros.incluirCiudad !== false,
  };
  const incluirArchivados = filtros.includeArchived === true;

  const paginado = "pagina" in filtros && filtros.pagina !== undefined ? filtros : null;
  if (paginado) {
    const limite = paginado.limite && paginado.limite > 0 ? paginado.limite : CONTACTOS_POR_PAGINA;
    const where = condicionesDeFiltro(organizationId, filtros);
    const archivado = condicionArchivado(incluirArchivados);
    const [[conteo], [general]] = await Promise.all([
      baseDb
        .select({ total: sql<number>`count(*)::int` })
        .from(schema.contact)
        .where(scoped(schema.contact.organizationId, organizationId, where, archivado)),
      // Total general = todos los contactos de la organización, sin filtros de la persona.
      baseDb
        .select({ total: sql<number>`count(*)::int` })
        .from(schema.contact)
        .where(scoped(schema.contact.organizationId, organizationId, archivado)),
    ]);
    const total = Number(conteo?.total ?? 0);
    const totalGeneral = Number(general?.total ?? 0);
    const posicion = paginaDeContactos(paginado.pagina, total, limite);
    const filas = total === 0 ? [] : await baseDb
      .select(filaSeleccionada())
      .from(schema.contact)
      .where(scoped(schema.contact.organizationId, organizationId, where, archivado))
      .orderBy(
        ...(paginado.recientes ? [] : [sql`${ORDEN_PRIORIDAD} asc`]),
        desc(schema.contact.updatedAt), schema.contact.id,
      )
      .limit(limite)
      .offset((posicion.pagina - 1) * limite);
    const [contacts, { currency }] = await Promise.all([
      armarContactos(organizationId, filas, incluirSaldo, baseDb, extras),
      getBranding(organizationId),
    ]);
    return {
      contacts,
      currency,
      total,
      totalGeneral,
      pagina: posicion.pagina,
      paginas: posicion.paginas,
      desde: filas.length > 0 ? posicion.desde : 0,
      hasta: filas.length > 0 ? Math.min(posicion.desde + filas.length - 1, total) : 0,
    };
  }

  const where = condicionesDeFiltro(organizationId, filtros);
  const archivado = condicionArchivado(incluirArchivados);
  const filas = await baseDb
    .select(filaSeleccionada())
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId, where, archivado))
    .orderBy(desc(schema.contact.updatedAt))
    .limit(CONTACTOS_LIMITE_HISTORICO);
  const [contacts, { currency }] = await Promise.all([
    armarContactos(organizationId, filas, incluirSaldo, baseDb, extras),
    getBranding(organizationId),
  ]);
  return { contacts, currency };
}

/**
 * 133 — Las mismas filas que se ven con los filtros puestos, todas las páginas, y
 * solo las columnas del CSV.
 */
export async function filasParaExportar(organizationId: string, filtros: FiltrosDirectorio) {
  return getDb()
    .select({
      id: schema.contact.id,
      name: schema.contact.name,
      phone: schema.contact.phone,
      cedula: schema.contact.nationalId,
      email: schema.contact.email,
      city: sql<string | null>`coalesce(${schema.contact.city}, ${CIUDAD_DE_DIRECCION})`,
    })
    .from(schema.contact)
    .where(scoped(
      schema.contact.organizationId, organizationId,
      condicionesDeFiltro(organizationId, filtros),
      condicionArchivado(filtros.includeArchived === true)
    ))
    .orderBy(schema.contact.name, schema.contact.id);
}
