import { log } from "@/lib/log-seguro";
import { huella } from "@/server/registro/huella";
import { and, eq, sql, type AnyColumn } from "drizzle-orm";
import { getDb, schema, type Ejecutor } from "@/lib/db";
import { codigoDeError, esErrorTransitorio } from "@/lib/db/errores";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { normalizeMx } from "@/lib/meta/client";
import { publish } from "@/server/events/bus";
import { getCredentialsByPhoneNumberId } from "@/server/whatsapp/credentials";
import { ensureAssetAvailable } from "@/server/whatsapp/media";
import type { Channel } from "@/lib/channels";
import type {
  WebhookMediaPayload,
  WebhookMessage,
  WebhookValue,
} from "@/server/inbox/webhook";
import {
  getOrCreateContactByIdentity,
  resolveIdentity,
  type ResolvedIdentity,
} from "@/server/inbox/identity";
import { AcuseSinMensaje, applyStatusUpdate } from "@/server/inbox/status";
import { prellenarOrigen } from "@/server/contacts-origin";
import { origenPrellenado } from "@/lib/origen-contacto";
import {
  anuncioDeWhatsapp,
  type AnuncioDeOrigen,
} from "@/server/attribution/referral";
import { registrarAnuncioDeOrigen } from "@/server/attribution/store";
import { onLeadActivity } from "@/server/inbox/lead-activity";
import { despachoActivo } from "@/server/brains/config";
import { procesarTodos } from "@/server/webhooks/procesar-todos";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { despacharAlCerebro } from "@/server/dispatch/encolar";
import { pasarAHumano } from "@/server/dispatch/outbox";
import { pausarIaPorRespuestaManual } from "@/server/inbox/pausa-manual";
import { devolverALaIaSiToca } from "@/server/inbox/reactivacion";
import { registrarReaccionWhatsApp } from "@/server/inbox/reacciones";
import { esReaccionable, type ReaccionDto } from "@/lib/reacciones";
import { registrarEdicionWhatsApp } from "@/server/inbox/ediciones";
import { payloadPublico, type RemoteMedia } from "@/server/inbox/remote-media";
import {
  aCitaDto,
  citaDelWebhook,
  resolverCita,
  type CitaEncontrada,
} from "@/server/inbox/quotes";

/**
 * Tipos que la bandeja sabe dibujar y el cerebro sabe leer. 074: el resto ya
 * no se descarta (ver `tipoDeEntrante`).
 */
const SUPPORTED_TYPES = new Set([
  "text",
  "image",
  "audio",
  "video",
  "document",
  "sticker",
  "location",
  "contacts",
]);

/** #78 — Respuestas de botón: entran como texto (ver `contenidoEntrante`). */
const BUTTON_REPLY_TYPES = new Set(["button", "interactive"]);

/**
 * 074 — Lo único que se ignora: eventos que no son un mensaje para el hilo
 * (avisos del sistema, el saludo de bienvenida, borrados, temporales).
 */
const IGNORED_TYPES = new Set(["system", "request_welcome", "revoke", "ephemeral"]);

/**
 * 074 — Qué hacer con un mensaje del webhook de WhatsApp según su tipo.
 *
 * - `normal`: se guarda y despierta al cerebro, como siempre.
 * - `sin_vista`: llegó, pero ni la bandeja lo sabe dibujar ni el cerebro leer
 *   (`unsupported`, encuestas, pedidos del catálogo…). Se guarda SIN su
 *   contenido —puede traer datos que nadie pidió guardar— para que el equipo
 *   sepa que llegó y lo abra en el teléfono. No despierta al cerebro.
 * - `edicion`: cambia un mensaje que ya existe (`ediciones.ts`).
 * - `reaccion`: tampoco es un mensaje; tiene su propio camino.
 * - `ignorar`: no es un mensaje.
 */
export function tipoDeEntrante(
  type: string
): "normal" | "sin_vista" | "edicion" | "reaccion" | "ignorar" {
  if (SUPPORTED_TYPES.has(type) || BUTTON_REPLY_TYPES.has(type)) return "normal";
  if (type === "edit") return "edicion";
  if (type === "reaction") return "reaccion";
  if (IGNORED_TYPES.has(type)) return "ignorar";
  return "sin_vista";
}

/**
 * #78 — Lo que escribió el cliente, también cuando lo hizo tocando un botón.
 *
 * Cuando el cliente toca un botón de respuesta rápida de una plantilla, Meta
 * manda `type: "button"` con el rótulo en `button.text`; cuando toca un botón
 * o una fila de lista de un mensaje interactivo, `type: "interactive"` con el
 * rótulo en `interactive.button_reply.title` o `interactive.list_reply.title`.
 * Para el negocio eso es un texto del cliente: entra a la bandeja, abre la
 * ventana de 24 h y dispara al agente igual que si lo hubiera tecleado. Se
 * guarda como `text` con el rótulo; el `payload`/`id` del botón no, porque el
 * mensaje no tiene campo para metadatos y el rótulo es lo que el cliente vio y
 * eligió. Devuelve null si la respuesta no trae ni rótulo ni identificador
 * (payload roto): quien llama la descarta con aviso, nunca revienta el webhook.
 */
export function contenidoEntrante(
  msg: WebhookMessage
): { type: string; text: string | null } | null {
  if (msg.type === "button") {
    const rotulo = limpio(msg.button?.text) ?? limpio(msg.button?.payload);
    return rotulo ? { type: "text", text: rotulo } : null;
  }
  if (msg.type === "interactive") {
    const reply = msg.interactive?.button_reply ?? msg.interactive?.list_reply;
    const rotulo = limpio(reply?.title) ?? limpio(reply?.id);
    return rotulo ? { type: "text", text: rotulo } : null;
  }
  return { type: msg.type, text: msg.text?.body ?? null };
}

function limpio(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

/** Tipos con archivo binario en Graph (008). */
const BINARY_MEDIA_TYPES = new Set([
  "image",
  "video",
  "audio",
  "document",
  "sticker",
] as const);

export type MediaInput = {
  kind: (typeof schema.mediaAsset.$inferSelect)["kind"];
  waMediaId: string | null;
  mimeType: string | null;
  fileName: string | null;
  caption: string | null;
  payload: unknown;
  fetchStatus: "available" | "pending";
};

/**
 * 074 — El adjunto de Instagram, Messenger o TikTok: sin id de Graph, con la
 * URL firmada y su origen en el payload. Se baja en segundo plano al llegar.
 */
export function mediaRemota(m: RemoteMedia): MediaInput {
  return {
    kind: m.kind,
    waMediaId: null,
    mimeType: null,
    fileName: null,
    caption: null,
    payload: { sourceUrl: m.sourceUrl, origen: m.origen },
    fetchStatus: "pending",
  };
}

/**
 * 008 — Extrae el adjunto de un mensaje del webhook (entrante o echo).
 * Tolerante: payload incompleto → null (el mensaje se conserva sin adjunto).
 */
export function mediaInputFrom(msg: WebhookMessage): MediaInput | null {
  if (msg.type === "location" && msg.location) {
    const { latitude, longitude } = msg.location;
    if (typeof latitude !== "number" || typeof longitude !== "number") {
      return null;
    }
    return {
      kind: "location",
      waMediaId: null,
      mimeType: null,
      fileName: null,
      caption: null,
      payload: msg.location,
      fetchStatus: "available",
    };
  }
  if (msg.type === "contacts" && Array.isArray(msg.contacts) && msg.contacts.length) {
    return {
      kind: "contacts",
      waMediaId: null,
      mimeType: null,
      fileName: null,
      caption: null,
      payload: msg.contacts,
      fetchStatus: "available",
    };
  }
  if ((BINARY_MEDIA_TYPES as Set<string>).has(msg.type)) {
    const media = msg[msg.type as "image" | "video" | "audio" | "document" | "sticker"] as
      | WebhookMediaPayload
      | undefined;
    if (!media?.id) return null;
    return {
      kind: msg.type as MediaInput["kind"],
      waMediaId: media.id,
      mimeType: media.mime_type ?? null,
      fileName: media.filename ?? null,
      caption: media.caption ?? null,
      payload: null,
      fetchStatus: "pending",
    };
  }
  return null;
}

/**
 * Crea el media_asset de un mensaje recién insertado, en su misma transacción:
 * o quedan los dos o ninguno, y el reintento del evento los repone juntos.
 */
async function registrarAdjunto(
  db: Ejecutor,
  organizationId: string,
  messageId: string,
  media: MediaInput
): Promise<typeof schema.mediaAsset.$inferSelect | null> {
  const inserted = await db
    .insert(schema.mediaAsset)
    .values({
      id: newId("mediaAsset"),
      organizationId,
      kind: media.kind,
      waMediaId: media.waMediaId,
      mimeType: media.mimeType,
      fileName: media.fileName,
      caption: media.caption,
      payload: media.payload ?? null,
      fetchStatus: media.fetchStatus,
    })
    .returning();
  const asset = inserted[0];
  if (!asset) return null;
  await db
    .update(schema.message)
    .set({ mediaAssetId: asset.id })
    .where(eq(schema.message.id, messageId));
  return asset;
}

/** Tras el commit: baja el binario sin bloquear la ingesta (FR-013). */
function descargarAdjunto(
  organizationId: string,
  messageId: string,
  asset: typeof schema.mediaAsset.$inferSelect | null
): void {
  if (asset?.fetchStatus !== "pending") return;
  // Si no llega a bajar, el pedido a demanda lo reintenta.
  // 044: al terminar se avisa a la bandeja, que pintó «descargando…».
  void ensureAssetAvailable(organizationId, asset.id)
    .then(() => avisarAdjuntoListo(organizationId, messageId, asset.id))
    .catch(() => {});
}

/**
 * 047 — La fila de la conversación, bloqueada: las ingestas de un mismo hilo
 * van de una en una. `no key update` porque quien inserta mensajes o despachos
 * toma la llave foránea y con `update` se bloquearían mutuamente.
 */
async function bloquearConversacion(
  db: Ejecutor,
  organizationId: string,
  conversationId: string
) {
  const [fila] = await db
    .select({
      aiEnabled: schema.conversation.aiEnabled,
      handoffAt: schema.conversation.handoffAt,
    })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .for("no key update");
  return fila;
}

/**
 * `created_at` ordena el hilo y alimenta el `since=` de la bandeja. `now()` es
 * el inicio de la transacción, anterior a la espera del bloqueo: un mensaje
 * confirmado después podría quedar con hora anterior y saltarse. Se toma ya
 * con el bloqueo, del reloj de la base y en UTC.
 */
const AHORA_CON_BLOQUEO = sql`(clock_timestamp() at time zone 'UTC')`;

/** La hora más nueva: un evento reintentado tarde no retrocede la conversación. */
function laMasNueva(columna: AnyColumn, at: Date) {
  return sql`greatest(${columna}, ${at.toISOString()}::timestamp)`;
}

type TrasCommit = (efecto: () => unknown) => void;

/**
 * 047 — Un efecto secundario del mensaje, en su savepoint: bandeja primero. Un
 * fallo del momento se propaga (se revierte todo y el evento se reintenta); uno
 * que se repetiría deshace solo este bloque, con sus avisos, y devuelve false.
 */
async function efectoSecundario(
  tx: Ejecutor,
  nombre: string,
  referencia: string,
  trasCommit: TrasCommit,
  efecto: (db: Ejecutor, trasCommit: TrasCommit) => Promise<void>
): Promise<boolean> {
  const avisos: (() => unknown)[] = [];
  try {
    await tx.transaction((sp) => efecto(sp, (aviso) => void avisos.push(aviso)));
  } catch (err) {
    if (esErrorTransitorio(err)) throw err;
    // Solo ids y código: el mensaje de Drizzle trae los parámetros (PII).
    log.error(
      "inbox", "falló un efecto secundario; el mensaje se guarda igual", { tipo: nombre.replace(/ /g, "_"), evento: referencia, codigo: codigoDeError(err) }
    );
    return false;
  }
  avisos.forEach(trasCommit);
  return true;
}

/**
 * El turno que correspondía no se pudo encolar: la conversación pasa a una
 * persona, como cuando el outbox agota sus intentos. Solo si correspondía.
 */
async function traspasarSiHabiaTurno(
  db: Ejecutor,
  organizationId: string,
  conversationId: string,
  trasCommit: TrasCommit
): Promise<void> {
  const c = schema.conversation;
  const [conv] = await db
    .select({ aiEnabled: c.aiEnabled, handoffAt: c.handoffAt, isTest: c.isTest })
    .from(c)
    .where(scoped(c.organizationId, organizationId, eq(c.id, conversationId)));
  if (!conv || !conv.aiEnabled || conv.handoffAt || conv.isTest) return;
  const p = schema.agentProfile;
  const [perfil] = await db
    .select({ enabled: p.enabled })
    .from(p)
    .where(scoped(p.organizationId, organizationId))
    .limit(1);
  if (!perfil?.enabled) return;
  await pasarAHumano(organizationId, conversationId, { db, trasCommit });
}

/**
 * Lo que sale después del commit (tiempo real, descargas, worker). Ya no puede
 * reintentarse —el mensaje está guardado—, así que un fallo solo se anota.
 */
async function ejecutarTrasCommit(efectos: (() => unknown)[]): Promise<void> {
  for (const efecto of efectos) {
    try {
      await efecto();
    } catch (err) {
      log.aviso("inbox", "falló un aviso posterior al guardado", undefined, err);
    }
  }
}

/**
 * Alta/resolución de contacto por teléfono (alta manual / seeds). La ingesta
 * del webhook usa `getOrCreateContactByIdentity` (003) — este helper deriva la
 * identidad del teléfono normalizado y delega ahí.
 */
export async function getOrCreateContact(
  organizationId: string,
  phone: string,
  name?: string | null
) {
  const normalized = normalizeMx(phone);
  return getOrCreateContactByIdentity(organizationId, {
    identity: normalized,
    phone: normalized,
    waUserId: null,
    profileName: name ?? null,
  });
}

export async function getOrCreateConversation(
  organizationId: string,
  contactId: string,
  opts?: { channel?: Channel; threadRef?: string | null }
) {
  const db = getDb();
  const inserted = await db
    .insert(schema.conversation)
    .values({
      id: newId("conversation"),
      organizationId,
      contactId,
      channel: opts?.channel ?? "whatsapp",
      channelThreadRef: opts?.threadRef ?? null,
      // 027: hereda la pausa del contacto en el mismo INSERT. Si se leyera
      // antes, cada mensaje entrante pagaría una consulta más, y entre la
      // lectura y la inserción cabría el primer turno del agente.
      aiEnabled: sql<boolean>`coalesce((select not c.ai_paused from contact c where c.id = ${contactId}), true)`,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted[0]) return inserted[0];

  const rows = await db
    .select()
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.contactId, contactId),
        eq(schema.conversation.isTest, false)
      )
    )
    .limit(1);
  const existing = rows[0];
  if (!existing) throw new Error("conversación no encontrada tras upsert");
  // 014: el hilo de la plataforma puede aparecer despues (o cambiar); se
  // guarda en cuanto se conoce para poder responder.
  if (opts?.threadRef && existing.channelThreadRef !== opts.threadRef) {
    await db
      .update(schema.conversation)
      .set({ channelThreadRef: opts.threadRef, updatedAt: new Date() })
      .where(eq(schema.conversation.id, existing.id));
    existing.channelThreadRef = opts.threadRef;
  }
  return existing;
}

/**
 * Procesa el `value` de un cambio `messages` del webhook: mensajes entrantes
 * (idempotentes por wa_message_id) y actualizaciones de estado.
 */
export async function processMessagesValue(value: WebhookValue): Promise<void> {
  const phoneNumberId = value.metadata?.phone_number_id;
  if (!phoneNumberId) return;

  const credentials = await getCredentialsByPhoneNumberId(phoneNumberId);
  if (!credentials) {
    // Caso típico: webhook/override configurado ANTES de guardar la conexión
    // en el wizard — el evento llega pero no hay a qué organización enrutarlo.
    log.aviso(
      "webhook", "evento para phone_number_id desconocido ({cuenta}): guarda la conexión en Configuración → WhatsApp para recibir mensajes", { cuenta: phoneNumberId }
    );
    return;
  }

  const organizationId = credentials.organizationId;

  let sinMensaje = 0;
  for (const status of value.statuses ?? []) {
    if (!(await applyStatusUpdate(organizationId, status))) sinMensaje++;
  }

  await procesarTodos(value.messages ?? [], async (msg) => {
    const clase = tipoDeEntrante(msg.type);
    // 072: la reacción no es un mensaje nuevo: se pega al que reacciona. No
    // abre la ventana ni despierta al cerebro.
    if (clase === "reaccion") {
      await registrarReaccionWhatsApp(organizationId, msg, value.contacts);
      return;
    }
    if (clase === "ignorar") return;
    if (clase === "edicion") {
      await registrarEdicionWhatsApp(organizationId, msg, {
        tipo: "cliente",
        contacts: value.contacts,
      });
      return;
    }
    if (clase === "sin_vista") {
      const quien = resolveIdentity(msg, value.contacts);
      if (!quien) {
        log.aviso("webhook", "mensaje sin identidad utilizable: descartado", { mensajeExterno: huella(msg.id) });
        return;
      }
      // Solo el tipo al log: el contenido puede traer datos del cliente.
      log.info(
        "webhook", "mensaje de un tipo sin vista propia: se guarda igual", { mensajeExterno: huella(msg.id), tipo: msg.type }
      );
      await ingestInboundMessage({
        organizationId,
        identity: quien,
        waMessageId: msg.id,
        type: msg.type,
        text: null,
        timestamp: msg.timestamp,
        media: null,
        replyToWaMessageId: citaDelWebhook(msg),
        anuncio: anuncioDeWhatsapp(msg.referral),
        despertar: false,
      });
      return;
    }
    const contenido = contenidoEntrante(msg);
    if (!contenido) {
      log.aviso(
        "webhook", "respuesta de botón sin rótulo ni identificador: descartada", { mensajeExterno: huella(msg.id), tipo: msg.type }
      );
      return;
    }
    const resolved = resolveIdentity(msg, value.contacts);
    if (!resolved) {
      // Mensaje sin NINGUNA identidad utilizable (ni teléfono ni BSUID):
      // registrar y descartar — jamás reventar el webhook (003).
      log.aviso(
        "webhook", "mensaje sin identidad utilizable (sin from ni from_user_id): descartado", { mensajeExterno: huella(msg.id) }
      );
      return;
    }
    await ingestInboundMessage({
      organizationId,
      identity: resolved,
      waMessageId: msg.id,
      type: contenido.type,
      text: contenido.text,
      timestamp: msg.timestamp,
      media: mediaInputFrom(msg),
      replyToWaMessageId: citaDelWebhook(msg),
      // 018: normalizado aquí, en el adaptador del canal; la ingesta no sabe
      // de qué forma lo mandó Meta.
      anuncio: anuncioDeWhatsapp(msg.referral),
    });
  });
  // Al final, para no frenar los mensajes del mismo cambio.
  if (sinMensaje > 0) throw new AcuseSinMensaje();
}

/**
 * 008 — Echoes de coexistence (`smb_message_echoes`): mensajes que el dueño
 * envió A MANO desde la app de WhatsApp Business del teléfono. Se registran
 * como salientes `origin='manual'` y pausan la IA (decisión del dueño
 * 2026-08-04). JAMÁS tocan la ventana de 24 h ni disparan al agente.
 */
export async function processEchoesValue(value: WebhookValue): Promise<void> {
  const phoneNumberId = value.metadata?.phone_number_id;
  if (!phoneNumberId) return;

  const credentials = await getCredentialsByPhoneNumberId(phoneNumberId);
  if (!credentials) {
    log.aviso(
      "webhook", "echo para phone_number_id desconocido ({cuenta}): descartado", { cuenta: phoneNumberId }
    );
    return;
  }

  // Meta documenta `message_echoes`; parser tolerante a `messages` (R1).
  const echoes = value.message_echoes ?? value.messages ?? [];
  const fallos: unknown[] = [];
  for (const echo of echoes) {
    const clase = tipoDeEntrante(echo.type);
    // 074: alguien del negocio editó desde el teléfono un mensaje suyo.
    if (clase === "edicion") {
      await registrarEdicionWhatsApp(credentials.organizationId, echo, { tipo: "negocio" });
      continue;
    }
    if (clase !== "normal" && clase !== "sin_vista") continue;
    if (!echo.to) {
      log.aviso("webhook", "echo sin destinatario: descartado", { mensajeExterno: huella(echo.id) });
      continue;
    }
    try {
      await ingestManualEcho(credentials.organizationId, echo);
    } catch (err) {
      // Un echo que falla no se lleva a los demás del mismo payload.
      log.error("webhook", "error procesando echo", { mensajeExterno: huella(echo.id) }, err);
      fallos.push(err);
    }
  }
  // 047 — Pero el evento sí se reintenta: darlo por procesado perdería la
  // pausa de la IA.
  if (fallos.length) throw fallos[0];
}

async function ingestManualEcho(
  organizationId: string,
  echo: WebhookMessage
): Promise<void> {
  const db = getDb();
  const identity = normalizeMx(echo.to!);

  const { contact } = await getOrCreateContactByIdentity(organizationId, {
    identity,
    phone: identity,
    waUserId: null,
    profileName: null,
  });
  const conversation = await getOrCreateConversation(organizationId, contact.id);

  const waTimestamp = toDate(echo.timestamp);
  // 074: una tarjeta o encuesta que el negocio mandó desde el teléfono se
  // guarda sin su contenido, como la del cliente.
  const sinVista = tipoDeEntrante(echo.type) === "sin_vista";

  const moduloActivo = await moduloAgenteActivado(organizationId);
  const mediaInput = sinVista ? null : mediaInputFrom(echo);

  // 047 — El mensaje y sus efectos, todo o nada: así un duplicado significa
  // «ya se completó» y el reintento de un fallo empieza de cero.
  const guardado = await db.transaction(async (tx) => {
    await bloquearConversacion(tx, organizationId, conversation.id);
    // Idempotencia dura: los mensajes ya registrados (o echoes repetidos) no
    // duplican efectos — mismo wa_message_id → sin inserción ni handoff extra.
    const inserted = await tx
      .insert(schema.message)
      .values({
        id: newId("message"),
        organizationId,
        conversationId: conversation.id,
        waMessageId: echo.id,
        direction: "out",
        type: echo.type,
        text: sinVista ? null : (echo.text?.body ?? null),
        status: "sent",
        origin: "manual",
        createdAt: AHORA_CON_BLOQUEO,
        // 039: el dueño también cita desde el teléfono.
        replyToWaMessageId: citaDelWebhook(echo),
        waTimestamp,
      })
      .onConflictDoNothing({ target: [schema.message.waMessageId] })
      .returning();
    const message = inserted[0];
    if (!message) return null; // duplicado

    // Si el adjunto no se puede registrar, el mensaje entra sin él.
    let asset: typeof schema.mediaAsset.$inferSelect | null = null;
    if (mediaInput) {
      const ok = await efectoSecundario(tx, "adjunto", message.id, () => {}, async (sp) => {
        asset = await registrarAdjunto(sp, organizationId, message.id, mediaInput);
      });
      if (!ok) asset = null;
    }

    // Solo lastMessageAt: un mensaje del negocio NUNCA abre la ventana de 24 h.
    await tx
      .update(schema.conversation)
      .set({
        lastMessageAt: laMasNueva(schema.conversation.lastMessageAt, waTimestamp),
        updatedAt: new Date(),
      })
      .where(eq(schema.conversation.id, conversation.id));

    // Sin savepoint a propósito: guardar el eco sin la pausa dejaría a la IA
    // contestando encima de una persona. Si falla, el evento se reintenta.
    // Pausa automática de la IA, idempotente y atómica (solo si no hay handoff).
    // 068: la misma que usa la Bandeja (`pausa-manual.ts`). 076: anota la hora
    // en que escribió la persona, la de Meta.
    await pausarIaPorRespuestaManual(organizationId, conversation.id, waTimestamp, {
      db: tx,
      moduloActivo,
    });
    return { message, asset };
  });
  if (!guardado) return;
  const { message, asset } = guardado;

  await ejecutarTrasCommit([
    () => descargarAdjunto(organizationId, message.id, asset),
    async () =>
      publish(organizationId, {
        type: "message.new",
        data: {
          conversationId: conversation.id,
          message: serializeMessage(
            message,
            asset,
            await resolverCita(organizationId, message).catch(() => null)
          ),
        },
      }),
    () =>
      publish(organizationId, {
        type: "conversation.updated",
        data: { conversation: { id: conversation.id } },
      }),
  ]);
}

export async function ingestInboundMessage(input: {
  organizationId: string;
  identity: ResolvedIdentity;
  waMessageId: string;
  type: string;
  text: string | null;
  timestamp: string;
  media?: MediaInput | null;
  /** 039: `wamid` del mensaje que el cliente citó, si citó alguno. */
  replyToWaMessageId?: string | null;
  /** 014: hilo en la plataforma de origen (Zernio); null en WhatsApp. */
  threadRef?: string | null;
  /** 016/018: el anuncio que abrió la conversación, ya normalizado por el canal. */
  anuncio?: AnuncioDeOrigen | null;
  /**
   * 074 — `false` guarda el mensaje sin despertar al cerebro: lo usan las
   * partes de un grupo de adjuntos que no son la última (nueve fotos juntas
   * son UN turno, con las nueve en la ráfaga) y lo que el cerebro no sabe
   * leer. Por defecto, true.
   */
  despertar?: boolean;
}): Promise<void> {
  const db = getDb();
  const { organizationId } = input;

  const { contact, isNew } = await getOrCreateContactByIdentity(
    organizationId,
    input.identity
  );
  // PROVISIONAL PROV-04 (087) — Al crear el contacto, su origen sale del canal (o de la red
  // del anuncio). Solo si falta: jamás pisa un origen puesto a mano. Si falla,
  // el mensaje entra igual.
  if (isNew) {
    await prellenarOrigen(
      organizationId,
      contact.id,
      origenPrellenado({ canal: contact.channel, anuncioUrl: input.anuncio?.sourceUrl })
    ).catch((err) => log.aviso("origen", "no se prellenó el origen", undefined, err));
  }
  const conversation = await getOrCreateConversation(
    organizationId,
    contact.id,
    { channel: contact.channel, threadRef: input.threadRef ?? null }
  );

  // 016/018 — Si el mensaje viene de un anuncio, capturar su origen ANTES del
  // dedup de mensaje: es idempotente por sí mismo (el primer anuncio gana) y
  // así un reintento de Meta que llegue con el referral no lo pierde por
  // haberse cortado antes en el dedup. Siempre, desde 018: la bandeja dice de
  // qué anuncio llegó cada quien; sin la bandera ATRIBUCION se guarda sin el
  // identificador de clic (lo decide `registrarAnuncioDeOrigen`). Si falla,
  // el mensaje del cliente entra igual: el anuncio es contexto, el mensaje es
  // lo que importa.
  if (input.anuncio) {
    try {
      await registrarAnuncioDeOrigen({
        organizationId,
        contactId: contact.id,
        conversationId: conversation.id,
        anuncio: input.anuncio,
      });
    } catch (err) {
      log.aviso("atribucion", "no se registró el anuncio", { conversacion: conversation.id }, err);
    }
  }

  const waTimestamp = toDate(input.timestamp);

  // Antes de abrir la transacción: dentro, toda consulta va por ella (pedir
  // otra conexión con el pool lleno de ingestas lo dejaría trabado).
  const despertar = input.despertar !== false;
  // Solo si hará falta: para despachar o para levantar una pausa. Si no se
  // puede leer, el fallo se trata dentro del efecto que lo necesita.
  let moduloActivo = false;
  let falloDelModulo: { error: unknown } | null = null;
  if (
    despertar &&
    (despachoActivo() || !conversation.aiEnabled || conversation.handoffAt)
  ) {
    try {
      moduloActivo = await moduloAgenteActivado(organizationId);
    } catch (error) {
      if (esErrorTransitorio(error)) throw error;
      falloDelModulo = { error };
    }
  }

  /**
   * 047 — Una sola transacción. El mensaje y la conversación (ventana, no
   * leídos) van todo o nada; adjunto, lead, vuelta de la IA y turno, cada uno
   * en su savepoint (`efectoSecundario`). Un fallo del momento revierte todo y
   * el evento se reintenta; si el mensaje ya existe, lo suyo ya se resolvió y
   * una reentrega no toca nada. Aquí dentro no hay red ni tiempo real.
   */
  const efectos: (() => unknown)[] = [];
  const trasCommit: TrasCommit = (efecto) => void efectos.push(efecto);
  await db.transaction(async (tx) => {
    const actual =
      (await bloquearConversacion(tx, organizationId, conversation.id)) ?? conversation;

    // Idempotencia dura: mismo wa_message_id → sin efectos adicionales.
    const inserted = await tx
      .insert(schema.message)
      .values({
        id: newId("message"),
        organizationId,
        conversationId: conversation.id,
        waMessageId: input.waMessageId,
        direction: "in",
        type: input.type,
        text: input.text,
        status: "delivered",
        replyToWaMessageId: input.replyToWaMessageId ?? null,
        waTimestamp,
        createdAt: AHORA_CON_BLOQUEO,
      })
      .onConflictDoNothing({ target: [schema.message.waMessageId] })
      .returning();
    const message = inserted[0];
    if (!message) return; // duplicado

    await tx
      .update(schema.conversation)
      .set({
        lastInboundAt: laMasNueva(schema.conversation.lastInboundAt, waTimestamp),
        lastMessageAt: laMasNueva(schema.conversation.lastMessageAt, waTimestamp),
        unreadCount: sql`${schema.conversation.unreadCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.conversation.id, conversation.id));

    // Si el adjunto no se puede registrar, el mensaje entra sin él.
    let asset: typeof schema.mediaAsset.$inferSelect | null = null;
    const { media } = input;
    if (media) {
      const ok = await efectoSecundario(tx, "adjunto", message.id, trasCommit, async (sp) => {
        asset = await registrarAdjunto(sp, organizationId, message.id, media);
      });
      if (!ok) asset = null;
      trasCommit(() => descargarAdjunto(organizationId, message.id, asset));
    }

    await efectoSecundario(tx, "lead", message.id, trasCommit, (sp, aviso) =>
      onLeadActivity(organizationId, contact.id, waTimestamp, { db: sp, trasCommit: aviso })
    );

    const avisarConversacion = () =>
      publish(organizationId, {
        type: "conversation.updated",
        data: { conversation: { id: conversation.id } },
      });
    trasCommit(async () =>
      publish(organizationId, {
        type: "message.new",
        data: {
          conversationId: conversation.id,
          message: serializeMessage(
            message,
            asset,
            await resolverCita(organizationId, message).catch(() => null)
          ),
        },
      })
    );
    trasCommit(avisarConversacion);

    // 074: las partes de un grupo que no son la última, y lo que el cerebro no
    // sabe leer, se quedan en la bandeja sin abrir un turno.
    if (!despertar) return;

    // 076: una pausa vencida, o un traspaso que el equipo dejó de atender, se
    // levanta con este mensaje del cliente, que es el que abre la ventana.
    // Antes del despacho, que lee la conversación ya sin pausa.
    if (!actual.aiEnabled || actual.handoffAt) {
      // Si falla, la conversación sigue en pausa: en manos de una persona.
      await efectoSecundario(tx, "vuelta de la IA", message.id, trasCommit, async (sp, aviso) => {
        if (falloDelModulo) throw falloDelModulo.error;
        const vuelta = await devolverALaIaSiToca(organizationId, conversation.id, new Date(), {
          db: sp,
          moduloActivo,
        });
        if (vuelta) aviso(avisarConversacion);
      });
    }

    // 036 — Quien contesta es el cerebro conectado; sin él, una persona. El
    // 025: `message.id` es lo que el despacho le debe al cerebro.
    if (despachoActivo()) {
      const encolado = await efectoSecundario(
        tx,
        "turno del cerebro",
        message.id,
        trasCommit,
        async (sp, aviso) => {
          if (falloDelModulo) throw falloDelModulo.error;
          await despacharAlCerebro(conversation.id, organizationId, message.id, {
            db: sp,
            moduloActivo,
            trasCommit: aviso,
          });
        }
      );
      if (!encolado) {
        // También en su savepoint: si el traspaso falla, el mensaje se queda.
        await efectoSecundario(tx, "traspaso a una persona", message.id, trasCommit, (sp, aviso) =>
          traspasarSiHabiaTurno(sp, organizationId, conversation.id, aviso)
        );
      }
    }
  });
  await ejecutarTrasCommit(efectos);
}

function toDate(timestamp: string): Date {
  const n = Number(timestamp);
  if (Number.isFinite(n) && n > 0) return new Date(n * 1000);
  return new Date();
}

/**
 * 044 — Publica el estado final del adjunto (disponible o fallido) para que la
 * burbuja deje de decir «descargando…» sin recargar.
 */
async function avisarAdjuntoListo(
  organizationId: string,
  messageId: string,
  assetId: string
): Promise<void> {
  const db = getDb();
  const [fila] = await db
    .select({ message: schema.message, asset: schema.mediaAsset })
    .from(schema.message)
    .innerJoin(schema.mediaAsset, eq(schema.mediaAsset.id, assetId))
    .where(scoped(schema.message.organizationId, organizationId, eq(schema.message.id, messageId)))
    .limit(1);
  if (!fila || fila.asset.fetchStatus === "pending") return;
  publish(organizationId, {
    type: "message.media",
    data: {
      conversationId: fila.message.conversationId,
      messageId,
      media: serializeMessage(fila.message, fila.asset).media,
    },
  });
}

export function serializeMessage(
  m: typeof schema.message.$inferSelect,
  media: typeof schema.mediaAsset.$inferSelect | null = null,
  /** 039: el mensaje citado ya resuelto (`resolverCitas`); null si no está. */
  cita: CitaEncontrada | null = null,
  /** 072: sus reacciones (`reaccionesDe`); un mensaje nuevo no tiene. */
  reactions: ReaccionDto[] = []
) {
  return {
    id: m.id,
    conversationId: m.conversationId,
    direction: m.direction,
    type: m.type,
    text: m.text,
    status: m.status,
    /** Motivo del fallo, ya traducido a algo accionable (`describeSendError`). */
    error: m.error,
    aiGenerated: m.aiGenerated,
    origin: m.origin,
    media: media
      ? {
          assetId: media.id,
          kind: media.kind,
          mimeType: media.mimeType,
          fileName: media.fileName,
          fileSize: media.fileSize,
          caption: media.caption,
          fetchStatus: media.fetchStatus,
          // 074: sin la URL firmada de origen de los canales sociales.
          payload: payloadPublico(media.payload),
        }
      : null,
    /** 039: se le puede responder citando (tiene id en la plataforma). */
    quotable: Boolean(m.waMessageId),
    replyTo: m.replyToWaMessageId ? aCitaDto(cita) : null,
    /** 072: tiene id en la plataforma con el que se puede reaccionar. */
    reactable: esReaccionable(m),
    reactions,
    /** 074: hora de la última edición, o null si nunca se editó. */
    editedAt: m.editedAt ? m.editedAt.toISOString() : null,
    /** 074: lo que decía antes de la primera edición. */
    originalText: m.editedAt ? m.originalText : null,
    createdAt: (m.waTimestamp ?? m.createdAt).toISOString(),
    // 113 — Aditivo: la hora de llegada del servidor, que es la que ordena y
    // pagina (no se confunde con la hora visible de WhatsApp).
    serverCreatedAt: m.createdAt.toISOString(),
  };
}
