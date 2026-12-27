import { conSesion } from "@/server/http/compartido";
import {
  MAX_TEXT_CHARS_ANY_CHANNEL,
  TEXT_TOO_LONG_ANY_CHANNEL,
} from "@/server/channels/capabilities";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import {
  getConversation,
  listMessages,
  listMessagesPagina,
  type FilaMensaje,
} from "@/server/inbox/queries";
import { serializeMessage } from "@/server/inbox/ingest";
import { resolverCitas } from "@/server/inbox/quotes";
import { reaccionesDe } from "@/server/inbox/reacciones";
import { SendError, sendStructured, sendText } from "@/server/inbox/send";
import { pausarIaTrasEnvioDeLaBandeja } from "@/server/inbox/pausa-manual";
import { leerParametrosMensajes } from "@/lib/paginacion-bandeja";


type Params = { params: Promise<{ id: string }> };

export const GET = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const row = await getConversation(session.organizationId, id);
  if (!row) return apiError(404, "not_found", "Conversación no encontrada");

  const url = new URL(req.url);
  const lectura = leerParametrosMensajes(url);
  if (!lectura.ok) {
    return apiError(422, lectura.error.code, lectura.error.message);
  }

  let filas: FilaMensaje[];
  let pagina: {
    hayAnteriores: boolean;
    cursorAnterior: string | null;
    hayPosteriores: boolean;
    cursorSiguiente: string | null;
  } | null = null;

  if (lectura.parametros.modo === "legado") {
    const sinceParam = url.searchParams.get("since");
    const since = sinceParam ? new Date(sinceParam) : undefined;
    filas = await listMessages(
      session.organizationId,
      id,
      since && !Number.isNaN(since.getTime()) ? since : undefined
    );
  } else {
    const resultado = await listMessagesPagina(
      session.organizationId,
      id,
      lectura.parametros
    );
    if (!resultado) return apiError(404, "not_found", "Mensaje no encontrado");
    filas = resultado.filas;
    pagina = {
      hayAnteriores: resultado.hayAnteriores,
      cursorAnterior: resultado.cursorAnterior,
      hayPosteriores: resultado.hayPosteriores,
      cursorSiguiente: resultado.cursorSiguiente,
    };
  }

  // 039: las citas del hilo se resuelven en un solo query.
  const citas = await resolverCitas(
    session.organizationId,
    filas.map((r) => r.message)
  );
  // 072: y sus reacciones, también en uno.
  const reacciones = await reaccionesDe(
    session.organizationId,
    filas.map((r) => r.message.id)
  );
  const messages = filas.map((r) =>
    serializeMessage(
      r.message,
      r.media,
      r.message.replyToWaMessageId
        ? citas.get(r.message.replyToWaMessageId) ?? null
        : null,
      reacciones.get(r.message.id) ?? []
    )
  );
  return Response.json(pagina ? { messages, ...pagina } : { messages });
});

// 039: id LOCAL del mensaje al que se responde citando (opcional).
const replyToMessageId = z.string().trim().min(1).max(64).optional();

// 008: además de texto, el body acepta ubicación y contactos (discriminado
// por `type`; sin `type` sigue siendo texto — compat con clientes previos).
// Opcional: la interfaz manda una por envío; repetirla no reenvía.
const clientKey = z.string().trim().min(8).max(100).optional();

const sendSchema = z.union([
  z.object({
    type: z.literal("text").optional(),
    // 022: el tope de aquí es el del canal que más admite; el de cada
    // canal lo comprueba el envío (`text_too_long`).
    text: z.string().trim().min(1).max(MAX_TEXT_CHARS_ANY_CHANNEL, TEXT_TOO_LONG_ANY_CHANNEL),
    replyToMessageId,
    clientKey,
  }),
  z.object({
    type: z.literal("location"),
    location: z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      name: z.string().trim().max(1000).optional(),
      address: z.string().trim().max(1000).optional(),
    }),
    replyToMessageId,
  }),
  z.object({
    type: z.literal("contacts"),
    contacts: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(200),
          phone: z.string().trim().min(5).max(30),
        })
      )
      .min(1)
      .max(5),
    replyToMessageId,
  }),
]);

const SEND_ERROR_STATUS: Record<SendError["code"], number> = {
  sandbox_violation: 403,
  not_connected: 409,
  reconnect_required: 409,
  window_closed: 409,
  message_limit: 409,
  text_too_long: 422,
  meta_error: 422,
  meta_unavailable: 503,
  upload_failed: 502,
  reply_unavailable: 422,
  send_unknown: 409,
};

export const POST = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, sendSchema);
  if (!body.ok) return body.response;

  try {
    const data = body.data;
    const result =
      "text" in data
        ? await sendText({
            conversationId: id,
            organizationId: session.organizationId,
            text: data.text,
            replyToMessageId: data.replyToMessageId,
            clientKey: data.clientKey,
          })
        : data.type === "location"
          ? await sendStructured({
              conversationId: id,
              organizationId: session.organizationId,
              kind: "location",
              location: data.location,
              replyToMessageId: data.replyToMessageId,
            })
          : await sendStructured({
              conversationId: id,
              organizationId: session.organizationId,
              kind: "contacts",
              contacts: data.contacts,
              replyToMessageId: data.replyToMessageId,
            });
    // 068: contestó una persona (desde la Bandeja o, por la API v1, con una
    // llave suya); la IA se hace a un lado, igual que si lo hubiera hecho
    // desde el teléfono. Solo tras un envío que salió.
    await pausarIaTrasEnvioDeLaBandeja(session.organizationId, id);
    return Response.json({ messageId: result.messageId });
  } catch (err) {
    if (err instanceof SendError) {
      // Dos códigos: con `send_unknown` el mensaje ya está en el hilo.
      if (err.code === "send_unknown" && !err.messageId) {
        return apiError(409, "send_unknown_unsaved", err.message);
      }
      return apiError(SEND_ERROR_STATUS[err.code], err.code, err.message);
    }
    throw err;
  }
});
