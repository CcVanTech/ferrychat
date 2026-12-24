import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  notInArray,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isWindowOpen, replyWindow, windowRemainingMs } from "@/server/inbox/window";
import { capabilitiesFor, windowMsFor } from "@/server/channels/capabilities";
import { CHANNEL_CAPABILITIES } from "@/server/channels/capabilities";
import type { Channel } from "@/lib/channels";
import type { ConversationDto } from "@/lib/types";
import { businessTimezone } from "@/server/analytics/period";
import { finDePausa, type DuracionPausa } from "@/server/inbox/reactivacion";
import {
  aFecha,
  esperaConVentana,
  esperaDesdeSql,
  ventanaContestableAbiertaSql,
} from "@/server/inbox/esperando";
import type { EsperaDto } from "@/lib/esperando";
import { digitsOnly, normalizeText } from "@/lib/search";
import { patronLike } from "@/lib/busqueda-mensajes";
import { POR_VENCER_MS } from "@/lib/filtros-bandeja";
import {
  crearCursorConversacionFijado,
  crearCursorConversacionLista,
  crearCursorMensaje,
  cursorDeConversacionCoincide,
  type CursorConversacion,
  type CursorMensaje,
} from "@/lib/paginacion-bandeja";

/**
 * 018 — El anuncio de origen viaja con la conversación. La llave única
 * (organización, conversación) garantiza a lo más una fila por renglón, así
 * que el LEFT JOIN no multiplica la lista.
 */
const anuncioDeLaConversacion = and(
  eq(schema.adAttribution.organizationId, schema.conversation.organizationId),
  eq(schema.adAttribution.conversationId, schema.conversation.id)
);

const anuncioDeLista = {
  id: schema.adAttribution.id,
  headline: schema.adAttribution.headline,
  sourceId: schema.adAttribution.sourceId,
  sourceType: schema.adAttribution.sourceType,
};

function aAnuncioDeLista(
  fila: {
    id: string | null;
    headline: string | null;
    sourceId: string | null;
    sourceType: string | null;
  } | null
): ConversationDto["anuncio"] {
  // Sin fila, drizzle devuelve el objeto con todo en null (o null a secas).
  if (!fila?.id) return null;
  return {
    headline: fila.headline,
    sourceId: fila.sourceId,
    sourceType: fila.sourceType,
  };
}

// 064 — `organization_id` primero: es la primera columna de
// `message_org_conv_idx`. Sin ella Postgres recorre TODOS los mensajes por
// cada conversación de la lista (segundos con unas decenas de miles).
const previewSql = sql<string | null>`(
  select coalesce(m.text, m.type)
  from message m
  where m.organization_id = ${schema.conversation.organizationId}
    and m.conversation_id = ${schema.conversation.id}
  order by m.created_at desc
  limit 1
)`;
const stageSql = sql<string | null>`(
  select s.name from lead l
  join pipeline_stage s on s.id = l.stage_id
  where l.contact_id = ${schema.contact.id}
  limit 1
)`;

type FilaDeLista = {
  conversation: typeof schema.conversation.$inferSelect;
  contact: typeof schema.contact.$inferSelect;
  preview: string | null;
  stageName: string | null;
  anuncio: {
    id: string | null;
    headline: string | null;
    sourceId: string | null;
    sourceType: string | null;
  } | null;
  esperaDesde: string | null;
};

function aDtoDeLista(
  r: FilaDeLista,
  ahora: Date,
  pinnedAt?: string | null
): ConversationDto {
  const dto = serializeConversation(
    r.conversation,
    r.contact,
    r.preview,
    r.stageName,
    aAnuncioDeLista(r.anuncio),
    esperaConVentana(r.conversation, aFecha(r.esperaDesde), { ahora })
  );
  // UI con sesión: pinnedAt siempre presente (ISO o null), como withPins.
  // API v1: la llave no es una persona y no lleva la propiedad.
  return pinnedAt !== undefined ? { ...dto, pinnedAt } : dto;
}

export async function listConversations(
  organizationId: string,
  since?: Date,
  /** 077 — La hora con la que se decide quién espera a una persona. */
  ahora: Date = new Date()
): Promise<ConversationDto[]> {
  const db = getDb();
  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      preview: previewSql,
      stageName: stageSql,
      anuncio: anuncioDeLista,
      // 077: desde cuándo espera a una persona. Las subconsultas solo corren
      // para las que pueden estar esperando: las demás cortan en el `case`.
      esperaDesde: esperaDesdeSql({ ahora }),
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.isTest, false),
        since ? gt(schema.conversation.updatedAt, since) : undefined
      )
    )
    .orderBy(desc(sql`coalesce(${schema.conversation.lastMessageAt}, ${schema.conversation.createdAt})`));

  return rows.map((r) => aDtoDeLista(r, ahora));
}

export async function getConversation(
  organizationId: string,
  conversationId: string
) {
  const db = getDb();
  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      anuncio: anuncioDeLista,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  const row = rows[0];
  return row ? { ...row, anuncio: aAnuncioDeLista(row.anuncio) } : null;
}

export async function listMessages(
  organizationId: string,
  conversationId: string,
  since?: Date
) {
  const db = getDb();
  return db
    .select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(
      schema.mediaAsset,
      eq(schema.message.mediaAssetId, schema.mediaAsset.id)
    )
    .where(
      scoped(
        schema.message.organizationId,
        organizationId,
        eq(schema.message.conversationId, conversationId),
        since ? gt(schema.message.createdAt, since) : undefined
      )
    )
    .orderBy(schema.message.createdAt);
}

export type FilaMensaje = {
  message: typeof schema.message.$inferSelect;
  media: typeof schema.mediaAsset.$inferSelect | null;
};

type FilaMensajeConCursor = FilaMensaje & { cursorFecha: string };

export type PaginaMensajes = {
  filas: FilaMensaje[];
  hayAnteriores: boolean;
  cursorAnterior: string | null;
  hayPosteriores: boolean;
  cursorSiguiente: string | null;
};

const cursorFechaMensaje = sql<string>`to_char(${schema.message.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

function seleccionMensaje() {
  return getDb()
    .select({
      message: schema.message,
      media: schema.mediaAsset,
      cursorFecha: cursorFechaMensaje,
    })
    .from(schema.message)
    .leftJoin(
      schema.mediaAsset,
      eq(schema.message.mediaAssetId, schema.mediaAsset.id)
    );
}

function whereMensajes(
  organizationId: string,
  conversationId: string,
  since: Date | undefined,
  extra: SQL | undefined
): SQL {
  return scoped(
    schema.message.organizationId,
    organizationId,
    eq(schema.message.conversationId, conversationId),
    since ? gt(schema.message.createdAt, since) : undefined,
    extra
  );
}

/** Comparación de la clave `(created_at, id)` contra el cursor, con microsegundos. */
function compararMensajeConCursor(cursor: CursorMensaje, operador: "<" | ">"): SQL {
  const fila = sql`(${schema.message.createdAt}, ${schema.message.id})`;
  const valor = sql`(${cursor.t}::timestamp, ${cursor.id})`;
  return operador === "<" ? sql`${fila} < ${valor}` : sql`${fila} > ${valor}`;
}

async function existeMensaje(
  organizationId: string,
  conversationId: string,
  since: Date | undefined,
  comparacion: SQL
): Promise<boolean> {
  const [fila] = await seleccionMensaje()
    .where(whereMensajes(organizationId, conversationId, since, comparacion))
    .limit(1);
  return Boolean(fila);
}

type FilaMensajeConDatos = FilaMensajeConCursor;

function aPaginaMensajes(
  tomadasDesc: FilaMensajeConDatos[],
  hayLadoAnterior: boolean,
  hayLadoPosterior: boolean
): PaginaMensajes {
  // `tomadasDesc` viene del más nuevo al más viejo; la API siempre responde en
  // orden ascendente (como el hilo).
  const ascendentes = [...tomadasDesc].reverse();
  const primera = ascendentes[0];
  const ultima = ascendentes.at(-1);
  const hayAnteriores = hayLadoAnterior && Boolean(primera);
  const hayPosteriores = hayLadoPosterior && Boolean(ultima);
  return {
    filas: ascendentes.map(({ message, media }) => ({ message, media })),
    hayAnteriores,
    cursorAnterior: hayAnteriores
      ? crearCursorMensaje(primera!.cursorFecha, primera!.message.id)
      : null,
    hayPosteriores,
    cursorSiguiente: hayPosteriores
      ? crearCursorMensaje(ultima!.cursorFecha, ultima!.message.id)
      : null,
  };
}

/**
 * 113 — Página de mensajes por cursor `(created_at, id)`.
 *
 * - Sin cursor: los últimos `limit`, en orden ascendente.
 * - `antes`: la página previa (más vieja que el cursor).
 * - `despues`: la página siguiente (más nueva que el cursor).
 * - `alrededor`: ventana centrada en un mensaje; null si no es de esta
 *   conversación y organización (la ruta lo vuelve 404).
 */
export async function listMessagesPagina(
  organizationId: string,
  conversationId: string,
  params: {
    limit: number;
    antes?: CursorMensaje;
    despues?: CursorMensaje;
    alrededor?: string;
    since?: Date;
  }
): Promise<PaginaMensajes | null> {
  const { limit, antes, despues, alrededor, since } = params;

  if (alrededor !== undefined) {
    const objetivo = await seleccionMensaje()
      .where(
        whereMensajes(
          organizationId,
          conversationId,
          undefined,
          eq(schema.message.id, alrededor)
        )
      )
      .limit(1);
    const centro = objetivo[0];
    if (!centro) return null;

    const cursorCentro: CursorMensaje = {
      t: centro.cursorFecha,
      id: centro.message.id,
    };
    const mayores = await seleccionMensaje()
      .where(
        whereMensajes(
          organizationId,
          conversationId,
          undefined,
          compararMensajeConCursor(cursorCentro, "<")
        )
      )
      .orderBy(desc(schema.message.createdAt), desc(schema.message.id))
      .limit(limit + 1);
    const menores = await seleccionMensaje()
      .where(
        whereMensajes(
          organizationId,
          conversationId,
          undefined,
          compararMensajeConCursor(cursorCentro, ">")
        )
      )
      .orderBy(asc(schema.message.createdAt), asc(schema.message.id))
      .limit(limit + 1);

    const presupuesto = limit - 1;
    const mitad = Math.floor(presupuesto / 2);
    // Reparte en mitades; si un lado se acaba, el otro llena la ventana.
    let nMayores = Math.min(mayores.length, mitad);
    let nMenores = Math.min(menores.length, presupuesto - nMayores);
    nMayores = Math.min(mayores.length, presupuesto - nMenores);
    nMenores = Math.min(menores.length, presupuesto - nMayores);

    const tomadosMayores = mayores.slice(0, nMayores).reverse();
    const tomadosMenores = menores.slice(0, nMenores);
    const filas = [...tomadosMayores, centro, ...tomadosMenores];
    return {
      filas: filas.map(({ message, media }) => ({ message, media })),
      hayAnteriores: mayores.length > nMayores,
      cursorAnterior:
        mayores.length > nMayores && filas[0]
          ? crearCursorMensaje(tomadosMayores.length ? filas[0].cursorFecha : centro.cursorFecha, filas[0].message.id)
          : null,
      hayPosteriores: menores.length > nMenores,
      cursorSiguiente:
        menores.length > nMenores && filas.at(-1)
          ? crearCursorMensaje(filas.at(-1)!.cursorFecha, filas.at(-1)!.message.id)
          : null,
    };
  }

  if (antes !== undefined) {
    const filas = await seleccionMensaje()
      .where(
        whereMensajes(
          organizationId,
          conversationId,
          since,
          compararMensajeConCursor(antes, "<")
        )
      )
      .orderBy(desc(schema.message.createdAt), desc(schema.message.id))
      .limit(limit + 1);
    const tomadas = filas.slice(0, limit);
    const hayAnteriores = filas.length > limit;
    const nueva = tomadas[0];
    const hayPosteriores =
      Boolean(nueva) &&
      (await existeMensaje(
        organizationId,
        conversationId,
        since,
        compararMensajeConCursor(
          { t: nueva!.cursorFecha, id: nueva!.message.id },
          ">"
        )
      ));
    return aPaginaMensajes(tomadas, hayAnteriores, hayPosteriores);
  }

  if (despues !== undefined) {
    const filas = await seleccionMensaje()
      .where(
        whereMensajes(
          organizationId,
          conversationId,
          since,
          compararMensajeConCursor(despues, ">")
        )
      )
      .orderBy(asc(schema.message.createdAt), asc(schema.message.id))
      .limit(limit + 1);
    const tomadas = filas.slice(0, limit);
    const hayPosteriores = filas.length > limit;
    const masVieja = tomadas[0];
    const hayAnteriores =
      Boolean(masVieja) &&
      (await existeMensaje(
        organizationId,
        conversationId,
        since,
        compararMensajeConCursor(
          { t: masVieja!.cursorFecha, id: masVieja!.message.id },
          "<"
        )
      ));
    // aPaginaMensajes espera de más nueva a más vieja.
    return aPaginaMensajes([...tomadas].reverse(), hayAnteriores, hayPosteriores);
  }

  const filas = await seleccionMensaje()
    .where(whereMensajes(organizationId, conversationId, since, undefined))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id))
    .limit(limit + 1);
  const tomadas = filas.slice(0, limit);
  return aPaginaMensajes(tomadas, filas.length > limit, false);
}

const CON_ACENTO = "áàäâãéèëêíìïîóòöôõúùüûñç";
const SIN_ACENTO = "aaaaaeeeeiiiiooooouuuunc";
const nombrePlanoSql = sql`translate(lower(${schema.contact.name}), ${CON_ACENTO}, ${SIN_ACENTO})`;

function condicionBusqueda(q: string): SQL | undefined {
  const normalizada = normalizeText(q.trim());
  if (!normalizada) return undefined;
  const porNombre = sql`${nombrePlanoSql} like ${patronLike(normalizada)} escape '\\'`;
  const digitos = digitsOnly(q);
  if (digitos.length < 3) return porNombre;
  const porTelefono = sql`regexp_replace(coalesce(${schema.contact.phone}, ''), '\\D', '', 'g') like ${`%${digitos}%`}`;
  return sql`(${porNombre} or ${porTelefono})`;
}

/** «Por vencer» (052) en SQL: ventana abierta a la que le quedan 2 h o menos. */
function condicionPorVencer(ahora: Date): SQL {
  const instante = ahora.getTime();
  const partes = (Object.keys(CHANNEL_CAPABILITIES) as Channel[])
    .map((channel) => {
      const ventana = windowMsFor(channel);
      if (!Number.isFinite(ventana)) return null;
      const desde = new Date(instante - (ventana - POR_VENCER_MS)).toISOString();
      const hasta = new Date(instante - ventana).toISOString();
      return sql`(${schema.conversation.channel} = ${channel} and ${schema.conversation.lastInboundAt} > ${hasta}::timestamp and ${schema.conversation.lastInboundAt} <= ${desde}::timestamp)`;
    })
    .filter((parte): parte is SQL => parte !== null);
  if (partes.length === 0) return sql`false`;
  return sql`(${sql.join(partes, sql` or `)})`;
}

function condicionEsperando(ahora: Date): SQL {
  return and(
    sql`${esperaDesdeSql({ ahora })} is not null`,
    ventanaContestableAbiertaSql(ahora)
  )!;
}

export type ParametrosListaConversaciones = {
  limit: number;
  cursor?: CursorConversacion;
  q?: string;
  stage?: string;
  channel?: Channel;
  porVencer?: boolean;
  deAnuncios?: boolean;
  filter?: "esperando" | "no_leidas";
  since?: Date;
  contacto?: string;
  incluir?: string[];
};

/**
 * `orden` es la clave EXACTA (microsegundos) con la que la base ordenó: la
 * misma del cursor. El cliente intercala con ella y no con otra hora.
 */
export type ConversacionDePagina = ConversationDto & { orden: string };

export type PaginaConversaciones = {
  /** Solo con `incluir`: esos chats, y si cumplen los filtros de la vista. */
  incluidas?: (ConversacionDePagina & { cumple: boolean })[];
  /** Solo en la primera página de la Bandeja: las etapas del embudo. */
  etapas?: string[];
  conversations: ConversacionDePagina[];
  hayMas: boolean;
  cursorSiguiente: string | null;
};

type OrdenLista = "ultimo" | "espera";

const cursorFechaUltimo = sql<string>`to_char(coalesce(${schema.conversation.lastMessageAt}, ${schema.conversation.createdAt}), 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

function condicionBaseLista(
  organizationId: string,
  params: ParametrosListaConversaciones,
  ahora: Date
): SQL {
  return scoped(
    schema.conversation.organizationId,
    organizationId,
    eq(schema.conversation.isTest, false),
    params.since ? gt(schema.conversation.updatedAt, params.since) : undefined,
    params.q ? condicionBusqueda(params.q) : undefined,
    params.stage ? sql`${stageSql} = ${params.stage}` : undefined,
    params.channel ? eq(schema.conversation.channel, params.channel) : undefined,
    params.porVencer ? condicionPorVencer(ahora) : undefined,
    params.deAnuncios ? sql`${schema.adAttribution.id} is not null` : undefined,
    params.filter === "no_leidas"
      ? gt(schema.conversation.unreadCount, 0)
      : undefined,
    params.filter === "esperando" ? condicionEsperando(ahora) : undefined,
    params.contacto ? eq(schema.conversation.contactId, params.contacto) : undefined
  );
}

function condicionCursorLista(
  cursor: CursorConversacion | undefined,
  orden: OrdenLista,
  ahora: Date
): SQL | undefined {
  if (!cursor || cursor.fase !== "lista") return undefined;
  if (orden === "ultimo") {
    return sql`(coalesce(${schema.conversation.lastMessageAt}, ${schema.conversation.createdAt}), ${schema.conversation.id}) < (${cursor.t}::timestamp, ${cursor.id})`;
  }
  return sql`((${esperaDesdeSql({ ahora })})::timestamp, ${schema.conversation.id}) > (${cursor.t}::timestamp, ${cursor.id})`;
}

async function consultarLista(
  condiciones: SQL,
  orden: OrdenLista,
  cursor: CursorConversacion | undefined,
  limite: number,
  ahora: Date
) {
  const cursorOrden =
    orden === "ultimo"
      ? cursorFechaUltimo
      : sql<string>`to_char((${esperaDesdeSql({ ahora })})::timestamp, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
  const where = and(
    condiciones,
    condicionCursorLista(cursor, orden, ahora)
  )!;
  const ordenamiento =
    orden === "ultimo"
      ? [
          desc(
            sql`coalesce(${schema.conversation.lastMessageAt}, ${schema.conversation.createdAt})`
          ),
          desc(schema.conversation.id),
        ]
      : [
          asc(sql`(${esperaDesdeSql({ ahora })})::timestamp`),
          asc(schema.conversation.id),
        ];
  return getDb()
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      preview: previewSql,
      stageName: stageSql,
      anuncio: anuncioDeLista,
      esperaDesde: esperaDesdeSql({ ahora }),
      cursorOrden,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(where)
    .orderBy(...ordenamiento)
    .limit(limite);
}

async function consultarFijados(
  organizationId: string,
  userId: string,
  condiciones: SQL,
  cursorP: { p: string; id: string } | null,
  limite: number,
  ahora: Date
) {
  const where = and(
    condiciones,
    eq(schema.conversationPin.organizationId, organizationId),
    eq(schema.conversationPin.userId, userId),
    cursorP
      ? sql`(${schema.conversationPin.pinnedAt}, ${schema.conversation.id}) < (${cursorP.p}::timestamp, ${cursorP.id})`
      : undefined
  )!;
  return getDb()
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      preview: previewSql,
      stageName: stageSql,
      anuncio: anuncioDeLista,
      esperaDesde: esperaDesdeSql({ ahora }),
      pinnedAt: schema.conversationPin.pinnedAt,
      cursorPin: sql<string>`to_char(${schema.conversationPin.pinnedAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(schema.conversationPin)
    .innerJoin(
      schema.conversation,
      and(
        eq(schema.conversation.id, schema.conversationPin.conversationId),
        eq(schema.conversation.organizationId, schema.conversationPin.organizationId)
      )
    )
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(where)
    .orderBy(desc(schema.conversationPin.pinnedAt), desc(schema.conversation.id))
    .limit(limite);
}

async function extrasDePagina(
  organizationId: string,
  userId: string | null,
  params: ParametrosListaConversaciones,
  condiciones: SQL,
  orden: OrdenLista,
  ahora: Date
): Promise<Pick<PaginaConversaciones, "incluidas" | "etapas">> {
  const extras: Pick<PaginaConversaciones, "incluidas" | "etapas"> = {};
  if (userId !== null && !params.cursor) {
    const etapas = await getDb()
      .select({ name: schema.pipelineStage.name })
      .from(schema.pipelineStage)
      .where(scoped(schema.pipelineStage.organizationId, organizationId))
      .orderBy(asc(schema.pipelineStage.position));
    extras.etapas = [...new Set(etapas.map((e) => e.name))];
  }
  if (!params.incluir?.length) return extras;
  const pedidas = inArray(schema.conversation.id, params.incluir);
  const filas = await consultarLista(
    scoped(
      schema.conversation.organizationId,
      organizationId,
      eq(schema.conversation.isTest, false),
      pedidas
    ),
    orden,
    undefined,
    params.incluir.length,
    ahora
  );
  const cumplen = new Set(
    (await consultarLista(and(condiciones, pedidas)!, orden, undefined, params.incluir.length, ahora)).map(
      (f) => f.conversation.id
    )
  );
  const fijados = new Map(
    userId === null
      ? []
      : (await consultarFijados(organizationId, userId, and(eq(schema.conversation.isTest, false), pedidas)!, null, params.incluir.length, ahora)).map(
          (f) => [f.conversation.id, f] as const
        )
  );
  extras.incluidas = filas.map((fila) => {
    const pin = fijados.get(fila.conversation.id);
    return {
      ...aDtoDeLista(fila, ahora, userId === null ? undefined : (pin?.pinnedAt.toISOString() ?? null)),
      orden: pin?.cursorPin ?? fila.cursorOrden ?? "",
      cumple: cumplen.has(fila.conversation.id),
    };
  });
  return extras;
}

/**
 * 113 — Página de conversaciones por cursor, con los filtros de la Bandeja
 * resueltos en SQL y los fijados del usuario primero, sin repetirse.
 *
 * Orden normal: `(coalesce(last_message_at, created_at), id)` descendente.
 * Con `filter=esperando`: `(desde de la espera, id)` ascendente, como la
 * pestaña. Los fijados van arriba en cualquier vista y nunca aparecen también
 * en la lista de abajo.
 *
 * `userId` null = API v1/MCP: no hay fijados ni `pinnedAt`.
 */
export async function listConversationsPagina(
  organizationId: string,
  userId: string | null,
  params: ParametrosListaConversaciones,
  ahora: Date = new Date()
): Promise<PaginaConversaciones> {
  const orden: OrdenLista = params.filter === "esperando" ? "espera" : "ultimo";
  if (params.cursor && !cursorDeConversacionCoincide(params.cursor, orden)) {
    throw new Error("listConversationsPagina(): el cursor no corresponde al orden");
  }
  const cursor = params.cursor;
  const condiciones = condicionBaseLista(organizationId, params, ahora);

  let idsFijados: string[] = [];
  if (userId !== null) {
    const filasPin = await getDb()
      .select({ conversationId: schema.conversationPin.conversationId })
      .from(schema.conversationPin)
      .where(
        scoped(
          schema.conversationPin.organizationId,
          organizationId,
          eq(schema.conversationPin.userId, userId)
        )
      );
    idsFijados = filasPin.map((f) => f.conversationId);
  }
  const condicionesLista = idsFijados.length
    ? and(condiciones, notInArray(schema.conversation.id, idsFijados))!
    : condiciones;

  const salida: ConversacionDePagina[] = [];
  const extras = await extrasDePagina(organizationId, userId, params, condiciones, orden, ahora);
  let restante = params.limit;
  let ultimoFijado: { p: string; id: string } | null = null;

  // Fase de fijados: solo al empezar o siguiendo un cursor de fijados.
  if (userId !== null && (!cursor || cursor.fase === "fijados")) {
    const cursorPin =
      cursor && cursor.fase === "fijados"
        ? { p: cursor.p, id: cursor.id }
        : null;
    const filasPin = await consultarFijados(
      organizationId,
      userId,
      condiciones,
      cursorPin,
      restante + 1,
      ahora
    );
    if (filasPin.length > restante) {
      const tomadas = filasPin.slice(0, restante);
      for (const fila of tomadas) {
        salida.push({ ...aDtoDeLista(fila, ahora, fila.pinnedAt.toISOString()), orden: fila.cursorPin });
      }
      const ultima = tomadas.at(-1)!;
      return {
        ...extras,
        conversations: salida,
        hayMas: true,
        cursorSiguiente: crearCursorConversacionFijado(
          ultima.cursorPin,
          ultima.conversation.id
        ),
      };
    }
    for (const fila of filasPin) {
      salida.push({ ...aDtoDeLista(fila, ahora, fila.pinnedAt.toISOString()), orden: fila.cursorPin });
    }
    restante -= filasPin.length;
    const ultimaPin = filasPin.at(-1);
    if (ultimaPin) {
      ultimoFijado = {
        p: ultimaPin.cursorPin,
        id: ultimaPin.conversation.id,
      };
    }
    if (restante === 0) {
      // La página quedó llena de fijados. Si hay lista debajo, el siguiente
      // cursor termina los fijados y arranca la lista desde arriba.
      const sonda = await consultarLista(
        condicionesLista,
        orden,
        undefined,
        1,
        ahora
      );
      if (sonda.length === 0) {
        return { ...extras, conversations: salida, hayMas: false, cursorSiguiente: null };
      }
      return {
        ...extras,
        conversations: salida,
        hayMas: true,
        cursorSiguiente: crearCursorConversacionFijado(
          ultimoFijado!.p,
          ultimoFijado!.id
        ),
      };
    }
  }

  const filas = await consultarLista(
    condicionesLista,
    orden,
    cursor && cursor.fase === "lista" ? cursor : undefined,
    restante + 1,
    ahora
  );
  const tomadas = filas.slice(0, restante);
  for (const fila of tomadas) {
    salida.push({
      ...aDtoDeLista(fila, ahora, userId !== null ? null : undefined),
      orden: fila.cursorOrden,
    });
  }
  const hayMas = filas.length > restante;
  const ultima = tomadas.at(-1);
  let cursorSiguiente: string | null = null;
  if (hayMas && ultima) {
    cursorSiguiente = crearCursorConversacionLista(
      orden,
      ultima.cursorOrden,
      ultima.conversation.id
    );
  } else if (!hayMas && ultimoFijado && salida.length === params.limit) {
    // No hay lista debajo y la página acabó justo en fijados: no hay más.
    cursorSiguiente = null;
  }
  return { ...extras, conversations: salida, hayMas, cursorSiguiente };
}

export function serializeConversation(
  c: typeof schema.conversation.$inferSelect,
  contact: typeof schema.contact.$inferSelect,
  preview: string | null = null,
  stageName: string | null = null,
  anuncio: ConversationDto["anuncio"] = null,
  /**
   * 077 — Solo la lista lo calcula (`listConversations`). Quien serializa una
   * sola conversación (el PATCH) lo deja en null: la Bandeja relee la lista
   * con el evento que publica.
   */
  espera: EsperaDto | null = null
): ConversationDto {
  const caps = capabilitiesFor(c.channel);
  // 024: la extensión humana solo existe en los canales que la declaran.
  const reply =
    caps.humanAgentWindowMs !== null
      ? replyWindow(c.channel, c.lastInboundAt)
      : null;
  return {
    id: c.id,
    channel: c.channel,
    contact: { id: contact.id, name: contact.name, phone: contact.phone },
    stageName,
    aiEnabled: c.aiEnabled,
    handoffAt: c.handoffAt?.toISOString() ?? null,
    aiPausedUntil: c.aiPausedUntil?.toISOString() ?? null,
    handoffReason: c.handoffReason,
    lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    unreadCount: c.unreadCount,
    // 022: la ventana es la del canal (48 h en TikTok, 24 en los demás).
    windowOpen: isWindowOpen(c.lastInboundAt, new Date(), windowMsFor(c.channel)),
    windowRemainingMs: windowRemainingMs(
      c.lastInboundAt,
      new Date(),
      windowMsFor(c.channel)
    ),
    humanWindow: reply
      ? { open: reply.humanAgentTag, remainingMs: reply.humanAgentTag ? reply.operatorRemainingMs : 0 }
      : null,
    composer: {
      media: caps.outboundMedia,
      structured: caps.structuredMessages,
      // 039: la UI solo ofrece «Responder» donde el canal cita.
      quoteReply: caps.quoteReplies,
    },
    preview,
    espera,
    anuncio,
  };
}

export async function updateConversation(
  organizationId: string,
  conversationId: string,
  patch: {
    aiEnabled?: boolean;
    reactivate?: boolean;
    markRead?: boolean;
    /** 076 — Cuánto dura la pausa al apagar la IA. Sin él, indefinida. */
    pauseFor?: DuracionPausa;
  }
) {
  const db = getDb();
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.aiEnabled !== undefined) {
    set.aiEnabled = patch.aiEnabled;
    // «Hasta mañana» es en la zona del negocio: la de su agenda.
    set.aiPausedUntil = patch.aiEnabled
      ? null
      : patch.pauseFor && patch.pauseFor !== "indefinida"
        ? finDePausa(patch.pauseFor, await businessTimezone(organizationId))
        : null;
  }
  if (patch.reactivate) {
    set.handoffAt = null;
    set.handoffReason = null;
    set.aiEnabled = patch.aiEnabled ?? true;
    set.aiPausedUntil = null;
  }
  if (patch.markRead) set.unreadCount = 0;

  const updated = await db
    .update(schema.conversation)
    .set(set)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .returning();
  return updated[0] ?? null;
}
