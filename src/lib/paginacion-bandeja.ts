import { z } from "zod";
import type { Channel } from "@/lib/channels";

/**
 * 113 — Paginación por cursor de la Bandeja (mensajes y conversaciones).
 *
 * Módulo puro, sin base de datos ni React: los cursores opacos, su validación
 * con Zod y la lectura/validación de los parámetros de consulta. Los cursores
 * codifican la clave de orden `(instante, id)` con MICROSEGUNDOS conservados
 * como texto (Postgres guarda microsegundos y `Date` de JS los pierde): así no
 * se salta ni se repite un mensaje con el mismo instante.
 */

/** Mensajes por página si no se manda `limit`, y tope duro. */
export const MENSAJES_POR_PAGINA = 50;
export const MENSAJES_LIMITE_MAX = 100;
/** Conversaciones por página si no se manda `limit`, y tope duro. */
export const CONVERSACIONES_POR_PAGINA = 30;
export const CONVERSACIONES_LIMITE_MAX = 100;

/** Fecha-hora ISO UTC con milisegundos (3) o microsegundos (6). */
const TIEMPO_CURSOR_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(\d{3})?Z$/;
const ID_CURSOR_RE = /^[\w-]{1,64}$/;

/** Fecha civil y hora reales (sin 30 de febrero ni hora 24), con su texto. */
function tiempoDeCursorValido(t: string): boolean {
  if (!TIEMPO_CURSOR_RE.test(t) || Number.isNaN(Date.parse(t))) return false;
  const segundos = t.slice(0, 19);
  return new Date(`${segundos}Z`).toISOString().slice(0, 19) === segundos;
}

const tiempoCursor = z
  .string()
  .refine(tiempoDeCursorValido, "fecha-hora del cursor inválida");
const idCursor = z.string().regex(ID_CURSOR_RE, "id del cursor inválido");

const cursorMensajeSchema = z
  .object({
    v: z.literal(1),
    c: z.literal("mensaje"),
    t: tiempoCursor,
    id: idCursor,
  })
  .strict();

const cursorConversacionSchema = z.discriminatedUnion("fase", [
  z
    .object({
      v: z.literal(1),
      c: z.literal("conversacion"),
      fase: z.literal("fijados"),
      p: tiempoCursor,
      id: idCursor,
    })
    .strict(),
  z
    .object({
      v: z.literal(1),
      c: z.literal("conversacion"),
      fase: z.literal("lista"),
      o: z.enum(["ultimo", "espera"]),
      t: tiempoCursor,
      id: idCursor,
    })
    .strict(),
]);

export type CursorMensaje = { t: string; id: string };
export type CursorConversacion =
  | { fase: "fijados"; p: string; id: string }
  | { fase: "lista"; o: "ultimo" | "espera"; t: string; id: string };

function codificar(valor: object): string {
  return Buffer.from(JSON.stringify(valor)).toString("base64url");
}

function decodificar(token: string): unknown {
  try {
    return JSON.parse(Buffer.from(token, "base64url").toString());
  } catch {
    return null;
  }
}

export function crearCursorMensaje(t: string, id: string): string {
  return codificar({ v: 1, c: "mensaje", t, id });
}

export function leerCursorMensaje(token: string): CursorMensaje | null {
  const leido = cursorMensajeSchema.safeParse(decodificar(token));
  return leido.success ? { t: leido.data.t, id: leido.data.id } : null;
}

export function crearCursorConversacionFijado(p: string, id: string): string {
  return codificar({ v: 1, c: "conversacion", fase: "fijados", p, id });
}

export function crearCursorConversacionLista(
  o: "ultimo" | "espera",
  t: string,
  id: string
): string {
  return codificar({ v: 1, c: "conversacion", fase: "lista", o, t, id });
}

export function leerCursorConversacion(token: string): CursorConversacion | null {
  const leido = cursorConversacionSchema.safeParse(decodificar(token));
  if (!leido.success) return null;
  const d = leido.data;
  if (d.fase === "fijados") return { fase: "fijados", p: d.p, id: d.id };
  return { fase: "lista", o: d.o, t: d.t, id: d.id };
}

/** El cursor de conversaciones debe hablar del mismo orden que la vista. */
export function cursorDeConversacionCoincide(
  cursor: CursorConversacion,
  orden: "ultimo" | "espera"
): boolean {
  return cursor.fase === "fijados" || cursor.o === orden;
}

export type ErrorDeParametros = {
  code:
    | "parametros_invalidos"
    | "cursor_invalido"
    | "parametros_incompatibles"
    | "filtro_desconocido";
  message: string;
};

function error(
  code: ErrorDeParametros["code"],
  message: string
): { ok: false; error: ErrorDeParametros } {
  return { ok: false, error: { code, message } };
}

function leerLimite(
  crudo: string | null,
  defecto: number,
  maximo: number
): { ok: true; valor: number } | { ok: false; error: ErrorDeParametros } {
  if (crudo === null) return { ok: true, valor: defecto };
  const leido = z.coerce.number().int().min(1).max(maximo).safeParse(crudo);
  if (!leido.success) {
    return error("parametros_invalidos", `El límite debe ser un entero entre 1 y ${maximo}.`);
  }
  return { ok: true, valor: leido.data };
}

/** `since` conserva la compatibilidad: una fecha inválida se ignora como hoy. */
function leerSince(crudo: string | null): Date | undefined {
  if (!crudo) return undefined;
  const fecha = new Date(crudo);
  return Number.isNaN(fecha.getTime()) ? undefined : fecha;
}

export type ParametrosMensajes =
  | { modo: "legado" }
  | {
      modo: "pagina";
      limit: number;
      antes?: CursorMensaje;
      despues?: CursorMensaje;
      alrededor?: string;
      since?: Date;
    };

export function leerParametrosMensajes(
  url: URL
): { ok: true; parametros: ParametrosMensajes } | { ok: false; error: ErrorDeParametros } {
  const p = url.searchParams;
  const limitRaw = p.get("limit");
  const antesRaw = p.get("antes");
  const despuesRaw = p.get("despues");
  const alrededorRaw = p.get("alrededor");
  const since = leerSince(p.get("since"));

  if (limitRaw === null && antesRaw === null && despuesRaw === null && alrededorRaw === null) {
    return { ok: true, parametros: { modo: "legado" } };
  }

  const limite = leerLimite(limitRaw, MENSAJES_POR_PAGINA, MENSAJES_LIMITE_MAX);
  if (!limite.ok) return limite;

  let antes: CursorMensaje | undefined;
  if (antesRaw !== null) {
    const cursor = leerCursorMensaje(antesRaw);
    if (!cursor) return error("cursor_invalido", "El cursor «antes» no es válido.");
    antes = cursor;
  }
  let despues: CursorMensaje | undefined;
  if (despuesRaw !== null) {
    const cursor = leerCursorMensaje(despuesRaw);
    if (!cursor) return error("cursor_invalido", "El cursor «despues» no es válido.");
    despues = cursor;
  }

  let alrededor: string | undefined;
  if (alrededorRaw !== null) {
    const leido = z.string().trim().min(1).max(64).safeParse(alrededorRaw);
    if (!leido.success) {
      return error("parametros_invalidos", "El mensaje «alrededor» no tiene un id válido.");
    }
    alrededor = leido.data;
  }

  if (antes && despues) {
    return error("parametros_incompatibles", "No combines «antes» y «despues».");
  }
  if (alrededor && (antes || despues || since)) {
    return error(
      "parametros_incompatibles",
      "«alrededor» no se combina con «antes», «despues» ni «since»."
    );
  }

  return {
    ok: true,
    parametros: {
      modo: "pagina",
      limit: limite.valor,
      ...(antes ? { antes } : {}),
      ...(despues ? { despues } : {}),
      ...(alrededor ? { alrededor } : {}),
      ...(since ? { since } : {}),
    },
  };
}

function leerBooleano(
  crudo: string | null,
  nombre: string
): { ok: true; valor: boolean | undefined } | { ok: false; error: ErrorDeParametros } {
  if (crudo === null) return { ok: true, valor: undefined };
  if (crudo === "1" || crudo === "true") return { ok: true, valor: true };
  if (crudo === "0" || crudo === "false") return { ok: true, valor: false };
  return error("parametros_invalidos", `«${nombre}» debe ser 1, 0, true o false.`);
}

export type ParametrosConversaciones =
  | { modo: "legado"; filter?: "esperando" }
  | {
      modo: "pagina";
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
      /** Ids que se quieren de vuelta aunque no caigan en la página. */
      incluir?: string[];
    };

export function leerParametrosConversaciones(
  url: URL
): { ok: true; parametros: ParametrosConversaciones } | { ok: false; error: ErrorDeParametros } {
  const p = url.searchParams;
  const filterRaw = p.get("filter");
  if (filterRaw !== null && filterRaw !== "esperando" && filterRaw !== "no_leidas") {
    return error("filtro_desconocido", "Los filtros válidos son «esperando» y «no_leidas».");
  }

  const nuevos = ["limit", "cursor", "q", "stage", "channel", "porVencer", "deAnuncios", "contacto", "incluir"] as const;
  const usaNuevos =
    nuevos.some((nombre) => p.get(nombre) !== null) || filterRaw === "no_leidas";
  if (!usaNuevos) {
    return {
      ok: true,
      parametros: {
        modo: "legado",
        ...(filterRaw === "esperando" ? { filter: "esperando" as const } : {}),
      },
    };
  }

  const limite = leerLimite(p.get("limit"), CONVERSACIONES_POR_PAGINA, CONVERSACIONES_LIMITE_MAX);
  if (!limite.ok) return limite;

  let cursor: CursorConversacion | undefined;
  const cursorRaw = p.get("cursor");
  if (cursorRaw !== null) {
    const leido = leerCursorConversacion(cursorRaw);
    if (!leido) return error("cursor_invalido", "El cursor de conversaciones no es válido.");
    cursor = leido;
  }

  let q: string | undefined;
  const qRaw = p.get("q");
  if (qRaw !== null && qRaw.trim() !== "") {
    const leido = z.string().trim().max(200).safeParse(qRaw);
    if (!leido.success) return error("parametros_invalidos", "La búsqueda es demasiado larga.");
    q = leido.data;
  }

  let stage: string | undefined;
  const stageRaw = p.get("stage");
  if (stageRaw !== null && stageRaw.trim() !== "") {
    const leido = z.string().trim().max(200).safeParse(stageRaw);
    if (!leido.success) return error("parametros_invalidos", "La etapa no es válida.");
    stage = leido.data;
  }

  let channel: Channel | undefined;
  const channelRaw = p.get("channel");
  if (channelRaw !== null && channelRaw !== "") {
    const leido = z.enum(["whatsapp", "instagram", "messenger", "tiktok"]).safeParse(channelRaw);
    if (!leido.success) return error("parametros_invalidos", "El canal no es válido.");
    channel = leido.data;
  }

  const porVencer = leerBooleano(p.get("porVencer"), "porVencer");
  if (!porVencer.ok) return porVencer;
  const deAnuncios = leerBooleano(p.get("deAnuncios"), "deAnuncios");
  if (!deAnuncios.ok) return deAnuncios;

  const contactoRaw = p.get("contacto");
  if (contactoRaw !== null && !ID_CURSOR_RE.test(contactoRaw)) {
    return error("parametros_invalidos", "El contacto no es válido.");
  }
  const incluir = [...new Set((p.get("incluir") ?? "").split(",").filter(Boolean))];
  if (incluir.length > CONVERSACIONES_LIMITE_MAX || !incluir.every((id) => ID_CURSOR_RE.test(id))) {
    return error("parametros_invalidos", "La lista «incluir» no es válida.");
  }

  const since = leerSince(p.get("since"));
  const filter =
    filterRaw === "esperando" || filterRaw === "no_leidas" ? filterRaw : undefined;

  if (cursor) {
    const orden = filter === "esperando" ? "espera" : "ultimo";
    if (!cursorDeConversacionCoincide(cursor, orden)) {
      return error("cursor_invalido", "El cursor no corresponde a esta vista.");
    }
  }

  return {
    ok: true,
    parametros: {
      modo: "pagina",
      limit: limite.valor,
      ...(cursor ? { cursor } : {}),
      ...(q ? { q } : {}),
      ...(stage ? { stage } : {}),
      ...(channel ? { channel } : {}),
      ...(porVencer.valor !== undefined ? { porVencer: porVencer.valor } : {}),
      ...(deAnuncios.valor !== undefined ? { deAnuncios: deAnuncios.valor } : {}),
      ...(filter ? { filter } : {}),
      ...(since ? { since } : {}),
      ...(contactoRaw ? { contacto: contactoRaw } : {}),
      ...(incluir.length ? { incluir } : {}),
    },
  };
}
