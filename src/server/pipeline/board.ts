import { and, asc, eq, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { digitsOnly, normalizeText } from "@/lib/search";
import {
  crearCursorPipeline,
  escaparLike,
  leerCursorPipeline,
  type ParametrosTablero,
  type ResumenEtapa,
} from "@/lib/pipeline-tablero";
import { getBranding } from "@/server/branding";
import type { StageDto } from "@/lib/types";

export type BoardLeadDto = {
  id: string;
  stageId: string;
  position: number;
  lastActivityAt: string | null;
  contact: {
    id: string;
    name: string;
    phone: string | null;
    origin: "whatsapp" | "instagram" | "facebook" | "tiktok" | "otro" | null;
  };
  conversationId: string | null;
  amountCents: number | null;
  currency: string | null;
  priority: "alta" | "media" | "baja" | null;
};

type ParametrosPartes = Extract<ParametrosTablero, { modo: "partes" }>;

export type ResultadoTablero =
  | { ok: true; body: unknown }
  | { ok: false; status: number; code: string; message: string };

const UNACCENT_FROM = "áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ";
const UNACCENT_TO = "aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC";

const FORMATO_TIEMPO = 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"';

/** Un contacto con varias conversaciones no duplica su trato: se toma la primera. */
const CONVERSACION_DEL_CONTACTO = sql<string | null>`(
  select cv."id" from "conversation" cv
  where cv."organization_id" = ${schema.lead.organizationId}
    and cv."contact_id" = ${schema.contact.id}
    and cv."is_test" = false
  order by cv."id" asc
  limit 1
)`;

const RANK_PRIORIDAD = sql`case ${schema.lead.priority}
  when 'alta' then 0 when 'media' then 1 when 'baja' then 2 else 3 end`;

function condicionBusqueda(q: string | undefined): SQL | undefined {
  if (!q || !q.trim()) return undefined;
  const qLike = escaparLike(normalizeText(q.trim()));
  const qDigits = digitsOnly(q);
  const nombre = sql`lower(translate(${schema.contact.name}, ${UNACCENT_FROM}, ${UNACCENT_TO})) like ${`%${qLike}%`}`;
  const telefono = qDigits.length >= 3
    ? sql`regexp_replace(coalesce(${schema.contact.phone}, ''), '\\D', '', 'g') like ${`%${qDigits}%`}`
    : undefined;
  return telefono ? or(nombre, telefono) : nombre;
}

function condicionFiltros(
  filtros: ParametrosPartes["filtros"]
): SQL | undefined {
  const partes: SQL[] = [];

  if (filtros.prioridades.length > 0 || filtros.sinPrioridad) {
    const opciones: SQL[] = filtros.prioridades.map(
      (p) => sql`${schema.lead.priority} = ${p}`
    );
    if (filtros.sinPrioridad) opciones.push(sql`${schema.lead.priority} is null`);
    partes.push(opciones.length === 1 ? opciones[0]! : or(...opciones)!);
  }

  if (filtros.origenes.length > 0 || filtros.sinOrigen) {
    const opciones: SQL[] = filtros.origenes.map(
      (o) => sql`${schema.contact.origin} = ${o}`
    );
    if (filtros.sinOrigen) opciones.push(sql`${schema.contact.origin} is null`);
    partes.push(opciones.length === 1 ? opciones[0]! : or(...opciones)!);
  }

  if (partes.length === 0) return undefined;
  return partes.length === 1 ? partes[0]! : and(...partes)!;
}

function condicionFiltrado(q: string | undefined, filtros: ParametrosPartes["filtros"]): SQL | undefined {
  const busqueda = condicionBusqueda(q);
  const filtro = condicionFiltros(filtros);
  if (busqueda && filtro) return and(busqueda, filtro);
  return busqueda ?? filtro;
}

function rankDePrioridad(p: "alta" | "media" | "baja" | null): number {
  return p === "alta" ? 0 : p === "media" ? 1 : p === "baja" ? 2 : 3;
}

function esSumable(
  r: { amountCents: number | null; currency: string | null },
  currency: string
): boolean {
  return r.amountCents !== null && (r.currency ?? currency) === currency;
}

type FilaPagina = {
  id: string;
  stageId: string;
  position: number;
  lastActivityAt: Date | null;
  amountCents: number | null;
  currency: string | null;
  priority: "alta" | "media" | "baja" | null;
  contactId: string;
  contactName: string;
  contactPhone: string | null;
  contactOrigin: string | null;
  conversationId: string | null;
  tActividad: string | null;
  tCreacion: string;
};

function aDto(r: FilaPagina): BoardLeadDto {
  return {
    id: r.id,
    stageId: r.stageId,
    position: r.position,
    lastActivityAt: r.lastActivityAt?.toISOString() ?? null,
    amountCents: r.amountCents,
    currency: r.currency,
    priority: r.priority,
    conversationId: r.conversationId,
    contact: {
      id: r.contactId,
      name: r.contactName,
      phone: r.contactPhone,
      origin: r.contactOrigin as BoardLeadDto["contact"]["origin"],
    },
  };
}

async function resumenesDeEtapas(
  organizationId: string,
  currency: string,
  filtrados: ParametrosPartes
): Promise<Record<string, ResumenEtapa>> {
  const db = getDb();
  const filtro = condicionFiltrado(filtrados.q, filtrados.filtros);
  const cond = filtro ?? sql`true`;
  const sumable = sql`(${schema.lead.amountCents} is not null and coalesce(${schema.lead.currency}, ${currency}) = ${currency})`;

  const filas = await db
    .select({
      stageId: schema.lead.stageId,
      cantidad: sql<number>`count(*)::int`,
      filtrados: sql<number>`count(*) filter (where ${cond})::int`,
      totalCents: sql<string>`coalesce(sum(${schema.lead.amountCents}) filter (where (${cond}) and ${sumable}), 0)::bigint`,
      sinMonto: sql<number>`count(*) filter (where (${cond}) and ${schema.lead.amountCents} is null)::int`,
      otraMoneda: sql<number>`count(*) filter (where (${cond}) and ${schema.lead.amountCents} is not null and not ${sumable})::int`,
    })
    .from(schema.lead)
    .innerJoin(schema.contact, eq(schema.lead.contactId, schema.contact.id))
    .where(scoped(schema.lead.organizationId, organizationId))
    .groupBy(schema.lead.stageId);

  const resumenes: Record<string, ResumenEtapa> = {};
  for (const f of filas) {
    resumenes[f.stageId] = {
      cantidad: Number(f.cantidad),
      filtrados: Number(f.filtrados),
      totalCents: Number(f.totalCents),
      sinMonto: Number(f.sinMonto),
      otraMoneda: Number(f.otraMoneda),
    };
  }
  return resumenes;
}

function ordenSql(
  orden: ParametrosPartes["orden"],
  currency: string
): SQL[] {
  if (orden === "importantes") {
    return [
      sql`${RANK_PRIORIDAD} asc`,
      sql`${schema.lead.lastActivityAt} desc nulls last`,
      sql`${schema.lead.id} asc`,
    ];
  }
  if (orden === "recientes") {
    return [
      sql`${schema.lead.lastActivityAt} desc nulls last`,
      sql`${schema.lead.id} asc`,
    ];
  }
  if (orden === "antiguos") {
    return [
      sql`${schema.lead.createdAt} asc`,
      sql`${schema.lead.id} asc`,
    ];
  }
  const sumable = sql`(${schema.lead.amountCents} is not null and coalesce(${schema.lead.currency}, ${currency}) = ${currency})`;
  return [
    sql`case when ${sumable} then 0 else 1 end asc`,
    sql`case when ${sumable} then ${schema.lead.amountCents} else null end desc nulls last`,
    sql`${schema.lead.id} asc`,
  ];
}

function condicionCursor(
  parametros: ParametrosPartes,
  currency: string
):
  | { ok: true; condicion: SQL | undefined }
  | { ok: false; message: string } {
  if (!parametros.cursor) return { ok: true, condicion: undefined };

  const c = leerCursorPipeline(parametros.cursor);
  if (!c) return { ok: false, message: "El cursor del tablero no es válido." };
  const orden = parametros.orden;
  const id = sql`${schema.lead.id}`;

    if (orden === "importantes") {
    const k = c.clave as { r: number; t: string | null; id: string };
    const comparacionTiempo = k.t === null
      ? sql`${schema.lead.lastActivityAt} is null and ${id} > ${k.id}`
      : sql`(${schema.lead.lastActivityAt} < ${k.t}::timestamp or (${schema.lead.lastActivityAt} = ${k.t}::timestamp and ${id} > ${k.id}) or ${schema.lead.lastActivityAt} is null)`;
    return { ok: true, condicion: sql`(${RANK_PRIORIDAD} > ${k.r} or (${RANK_PRIORIDAD} = ${k.r} and (${comparacionTiempo})))` };
  }
  if (orden === "recientes") {
    const k = c.clave as { t: string | null; id: string };
    const comparacion = k.t === null
      ? sql`${schema.lead.lastActivityAt} is null and ${id} > ${k.id}`
      : sql`(${schema.lead.lastActivityAt} < ${k.t}::timestamp or (${schema.lead.lastActivityAt} = ${k.t}::timestamp and ${id} > ${k.id}) or ${schema.lead.lastActivityAt} is null)`;
    return { ok: true, condicion: sql`(${comparacion})` };
  }
  if (orden === "antiguos") {
    const k = c.clave as { t: string; id: string };
    return { ok: true, condicion: sql`(${schema.lead.createdAt} > ${k.t}::timestamp or (${schema.lead.createdAt} = ${k.t}::timestamp and ${id} > ${k.id}))` };
  }
  const k = c.clave as { r: 0 | 1; a: number | null; id: string };
  const sumable = sql`(${schema.lead.amountCents} is not null and coalesce(${schema.lead.currency}, ${currency}) = ${currency})`;
  const rank = sql`case when ${sumable} then 0 else 1 end`;
  if (k.r === 0) {
    if (k.a === null) return { ok: false, message: "El cursor de monto no tiene importe." };
    return { ok: true, condicion: sql`(${rank} > 0 or (${rank} = 0 and (${schema.lead.amountCents} < ${k.a} or (${schema.lead.amountCents} = ${k.a} and ${id} > ${k.id}))))` };
  }
  return { ok: true, condicion: sql`(${rank} = 1 and ${id} > ${k.id})` };
}

async function paginaDeEtapa(
  organizationId: string,
  etapa: string,
  parametros: ParametrosPartes,
  currency: string
): Promise<{ leads: BoardLeadDto[]; cursor: string | null; hayMas: boolean } | { error: string }> {
  const db = getDb();
  const filtro = condicionFiltrado(parametros.q, parametros.filtros);
  const cursor = condicionCursor(parametros, currency);
  if (!cursor.ok) return { error: cursor.message };

  const where = scoped(
    schema.lead.organizationId,
    organizationId,
    eq(schema.lead.stageId, etapa),
    filtro,
    cursor.condicion
  );

  const filas: FilaPagina[] = await db
    .select({
      id: schema.lead.id,
      stageId: schema.lead.stageId,
      position: schema.lead.position,
      lastActivityAt: schema.lead.lastActivityAt,
      amountCents: schema.lead.amountCents,
      currency: schema.lead.currency,
      priority: schema.lead.priority,
      contactId: schema.contact.id,
      contactName: schema.contact.name,
      contactPhone: schema.contact.phone,
      contactOrigin: schema.contact.origin,
      conversationId: CONVERSACION_DEL_CONTACTO,
      tActividad: sql<string | null>`to_char(${schema.lead.lastActivityAt}, ${FORMATO_TIEMPO})`,
      tCreacion: sql<string>`to_char(${schema.lead.createdAt}, ${FORMATO_TIEMPO})`,
    })
    .from(schema.lead)
    .innerJoin(schema.contact, eq(schema.lead.contactId, schema.contact.id))
    .where(where)
    .orderBy(...ordenSql(parametros.orden, currency))
    .limit(parametros.limite + 1);

  const hayMas = filas.length > parametros.limite;
  const tomadas = hayMas ? filas.slice(0, parametros.limite) : filas;
  let cursorSiguiente: string | null = null;

  if (hayMas && tomadas.length > 0) {
    const ultima = tomadas[tomadas.length - 1]!;
    if (parametros.orden === "importantes") {
      cursorSiguiente = crearCursorPipeline({
        orden: "importantes",
        e: etapa,
        k: { r: rankDePrioridad(ultima.priority), t: ultima.tActividad, id: ultima.id },
      });
    } else if (parametros.orden === "recientes") {
      cursorSiguiente = crearCursorPipeline({
        orden: "recientes",
        e: etapa,
        k: { t: ultima.tActividad, id: ultima.id },
      });
    } else if (parametros.orden === "antiguos") {
      cursorSiguiente = crearCursorPipeline({
        orden: "antiguos",
        e: etapa,
        k: { t: ultima.tCreacion, id: ultima.id },
      });
    } else {
      const sumable = esSumable(ultima, currency);
      cursorSiguiente = crearCursorPipeline({
        orden: "monto",
        e: etapa,
        k: { r: sumable ? 0 : 1, a: sumable ? ultima.amountCents : null, id: ultima.id },
      });
    }
  }

  return { leads: tomadas.map(aDto), cursor: cursorSiguiente, hayMas };
}

function etapasDto(
  stages: Array<typeof schema.pipelineStage.$inferSelect>
): StageDto[] {
  return stages.map((s) => ({
    id: s.id,
    name: s.name,
    position: s.position,
    kind: s.kind,
    color: s.color ?? null,
  }));
}

/** Modo de siempre: sin parámetros nuevos, misma forma que antes. */
export async function tableroCompleto(organizationId: string): Promise<unknown> {
  const db = getDb();
  const [stages, leads, branding] = await Promise.all([
    db
      .select()
      .from(schema.pipelineStage)
      .where(scoped(schema.pipelineStage.organizationId, organizationId))
      .orderBy(asc(schema.pipelineStage.position)),
    db
      .select({
        id: schema.lead.id,
        stageId: schema.lead.stageId,
        position: schema.lead.position,
        lastActivityAt: schema.lead.lastActivityAt,
        amountCents: schema.lead.amountCents,
        currency: schema.lead.currency,
        priority: schema.lead.priority,
        contactId: schema.contact.id,
        contactName: schema.contact.name,
        contactPhone: schema.contact.phone,
        contactOrigin: schema.contact.origin,
        conversationId: CONVERSACION_DEL_CONTACTO,
      })
      .from(schema.lead)
      .innerJoin(schema.contact, eq(schema.lead.contactId, schema.contact.id))
      .where(scoped(schema.lead.organizationId, organizationId))
      .orderBy(asc(schema.lead.position)),
    getBranding(organizationId),
  ]);

  return {
    currency: branding.currency,
    stages: etapasDto(stages),
    leads: leads.map((r) => ({
      id: r.id,
      stageId: r.stageId,
      position: r.position,
      lastActivityAt: r.lastActivityAt?.toISOString() ?? null,
      amountCents: r.amountCents,
      currency: r.currency,
      priority: r.priority,
      contact: {
        id: r.contactId,
        name: r.contactName,
        phone: r.contactPhone,
        origin: r.contactOrigin,
      },
      conversationId: r.conversationId,
    })),
  };
}

/** Modo por partes (aditivo): primera carga, resumen o página siguiente de una etapa. */
export async function tableroPorPartes(
  organizationId: string,
  parametros: ParametrosPartes
): Promise<ResultadoTablero> {
  const db = getDb();
  const [stages, branding] = await Promise.all([
    db
      .select()
      .from(schema.pipelineStage)
      .where(scoped(schema.pipelineStage.organizationId, organizationId))
      .orderBy(asc(schema.pipelineStage.position)),
    getBranding(organizationId),
  ]);
  const currency = branding.currency;

  if (parametros.etapa) {
    const etapaExiste = stages.some((s) => s.id === parametros.etapa);
    if (!etapaExiste) {
      return { ok: false, status: 404, code: "etapa_no_encontrada", message: "Etapa no encontrada" };
    }
    const pagina = await paginaDeEtapa(organizationId, parametros.etapa, parametros, currency);
    if ("error" in pagina) {
      return { ok: false, status: 422, code: "cursor_invalido", message: pagina.error };
    }
    return {
      ok: true,
      body: {
        currency,
        orden: parametros.orden,
        etapa: parametros.etapa,
        leads: pagina.leads,
        cursor: pagina.cursor,
        hayMas: pagina.hayMas,
      },
    };
  }

  const [resumenesCrudos] = await Promise.all([
    resumenesDeEtapas(organizationId, currency, parametros),
  ]);
  const resumenes: Record<string, ResumenEtapa> = {};
  for (const s of stages) {
    resumenes[s.id] = resumenesCrudos[s.id] ?? {
      cantidad: 0,
      filtrados: 0,
      totalCents: 0,
      sinMonto: 0,
      otraMoneda: 0,
    };
  }
  const totales = {
    total: Object.values(resumenes).reduce((n, r) => n + r.cantidad, 0),
    filtrados: Object.values(resumenes).reduce((n, r) => n + r.filtrados, 0),
  };

  if (parametros.soloResumen) {
    return {
      ok: true,
      body: {
        currency,
        orden: parametros.orden,
        stages: etapasDto(stages),
        resumenes,
        totales,
      },
    };
  }

  const paginasEntradas = await Promise.all(
    stages.map(async (s) => {
      const pagina = await paginaDeEtapa(organizationId, s.id, parametros, currency);
      const cuerpo = "error" in pagina
        ? { leads: [], cursor: null, hayMas: false }
        : pagina;
      return [s.id, cuerpo] as const;
    })
  );
  const paginas: Record<string, { leads: BoardLeadDto[]; cursor: string | null; hayMas: boolean }> = {};
  for (const [id, pagina] of paginasEntradas) paginas[id] = pagina;

  return {
    ok: true,
    body: {
      currency,
      orden: parametros.orden,
      stages: etapasDto(stages),
      resumenes,
      paginas,
      totales,
    },
  };
}
