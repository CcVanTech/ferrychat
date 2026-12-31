/**
 * 069 — Servidor MCP de FerryChat sobre Streamable HTTP, sin estado (puerto de Vocero Cloud).
 *
 * Solo hace falta la parte de herramientas del protocolo, así que se atiende
 * a mano en vez de cargar el SDK: cada POST trae un mensaje JSON-RPC y se
 * contesta con `application/json` (el transporte lo permite en lugar de SSE).
 * No hay sesión (`Mcp-Session-Id`) ni flujo de servidor a cliente: cada
 * petición se autentica sola con la llave, igual que la API v1.
 *
 * Aquí no se valida `Origin` contra DNS rebinding porque no hay credencial
 * ambiental que robar: sin `Authorization: Bearer vk_…` no se abre nada, y
 * una cookie de sesión no sirve en esta puerta.
 */
import { log } from "@/lib/log-seguro";
import { apiError } from "@/lib/api";
import { checkRateLimit } from "@/lib/rate-limit";
import { autenticarLlave, LIMITE_POR_MINUTO, limitado, type ApiSession } from "@/server/api-v1/handler";
import { permiteRutaV1 } from "@/server/permisos/guardas";
import { ofrecible } from "@/server/permisos/ofrecibles";
import { permite } from "@/server/permisos/politica";
import { registrarErrorSeguro } from "@/lib/log-seguro";
import { urlMetadatosRecurso } from "@/server/oauth/nucleo";
import { CORS, origenInstancia } from "@/server/oauth/puerta";
import { GUIA_CONFIGURAR } from "./guia";
import { GUIA_PROBAR } from "./guia-probar";
import {
  HERRAMIENTAS, herramientaPorNombre, operacionDe, permitidaPara, type Herramienta, type Llamada,
} from "./herramientas";
import type { AiProviderId } from "@/lib/ai/presets";
import { AiCredentialError, exigeLlaveNueva } from "@/server/ai/credentials";
import { baseUrlEfectiva } from "@/server/ai/settings";
import {
  argumentosInvalidos, exigeConfirmacion, resolverConfirmacion, volverAPedir, yaCreado, type Entrada,
} from "./confirmacion";
import { conPrecondicion, cuotaYaCobrada, llamadaDelMcp, PrecondicionIncumplida, type Precondicion } from "@/server/peticion-interna";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { definicionDeOperacion, esOperacion } from "@/lib/permisos/operaciones";

/**
 * 2.2 — Herramientas de configuración del agente de IA. Con el módulo no
 * activado no se listan ni se pueden llamar; las operativas del CRM (contactos,
 * pipeline, notas, citas, respuestas rápidas) siguen disponibles.
 */
export const HERRAMIENTAS_MODULO_IA: ReadonlySet<string> = new Set([
  "get_setup_status",
  "get_agent_config",
  "update_agent_config",
  "load_role",
  "simulate_conversation",
  "list_knowledge",
  "get_knowledge_size",
  "add_knowledge",
  "update_knowledge",
  "delete_knowledge",
  "get_brain",
  "get_ai_status",
  "save_ai_key",
]);

/** De la más nueva a la más vieja; si el cliente pide otra, se le ofrece la primera. */
export const VERSIONES = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;
export const SERVIDOR = { name: "ferrychat", title: "FerryChat", version: "1.1.0" };

const INSTRUCCIONES =
  "Estás conectado al CRM FerryChat de UN negocio (llama a whoami para saber cuál). " +
  "Sirve sobre todo para CONFIGURAR su agente de WhatsApp: empieza con get_setup_status, que dice qué falta y trae los " +
  "enlaces exactos donde se resuelve cada cosa; dáselos al usuario tal cual, sin inventar otros. La guía completa de cómo " +
  "configurar bien un agente está en el prompt configurar_ferrychat: síguela. Los datos del negocio van en el conocimiento, " +
  "nunca inventados, y no enciendas el agente sin el visto bueno del dueño. " +
  "Antes de encenderlo y después de cada cambio, pruébalo con simulate_conversation (sin WhatsApp, con su configuración " +
  "real y el agente que de verdad contesta; gasta saldo del proveedor de IA del negocio): la guía de cómo probar y qué escenarios " +
  "correr está en el prompt probar_agente. " +
  "También puedes buscar contactos, leer conversaciones, mover leads, dejar notas internas y agendar citas. " +
  "No puedes escribirle al cliente: eso se hace desde la Bandeja. " +
  "Con los permisos concedidos puedes además armar pedidos en borrador (nunca confirmarlos) y editar productos y promociones. " +
  "Las acciones sensibles (borrar, cargar un rol, guardar la llave de IA, cambiar instrucciones o encender el agente, cambiar precios o promociones) responden confirmation_required con un enlace: dáselo a la persona y repite la misma llamada cuando lo haya aprobado. " +
  "Las horas de las citas van en UTC; la zona del negocio viene en list_bookings.";

/** 137 — Para una credencial sin contactos ni conversaciones: solo lo que puede hacer. */
const INSTRUCCIONES_COMERCIALES =
  "Estás conectado al CRM FerryChat de UN negocio (llama a whoami para saber cuál). Esta conexión solo puede hacer lo " +
  "concedido: usa las herramientas que tools/list enseña. No ves contactos ni conversaciones.";

/** Prompts del servidor: la guía de configuración, para cualquier cliente MCP. */
const PROMPTS = [
  {
    name: "configurar_ferrychat",
    title: "Configurar el agente de FerryChat",
    description:
      "Guía paso a paso para configurar bien el agente de agendamiento del negocio: diagnóstico, enlaces, entrevista al dueño, conocimiento, instrucciones, agenda y encendido.",
    texto: GUIA_CONFIGURAR,
  },
  {
    name: "probar_agente",
    title: "Probar el agente sin WhatsApp",
    description:
      "Cómo enseñarle al dueño cómo contesta su agente con simulaciones de su configuración real: escenarios por caso de uso (agendamiento, preguntas frecuentes, campaña o venta) y los casos difíciles.",
    texto: GUIA_PROBAR,
  },
];

type Id = string | number | null;
type Mensaje = { jsonrpc?: unknown; id?: Id; method?: unknown; params?: unknown };

const resultado = (id: Id, result: unknown) => ({ jsonrpc: "2.0", id, result });
const fallo = (id: Id, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

function descripcionPublica(t: Herramienta) {
  const description = t.name === "update_agent_config"
    ? `${t.description} Cambiar instrucciones, reglas de escalado o el encendido exige que una persona lo apruebe en el CRM.`
    : exigeConfirmacion(t.name, { body: {} } as Llamada)
      ? `${t.description} Exige que una persona lo apruebe en el CRM antes de ejecutarse.`
      : t.description;
  return { name: t.name, title: t.title, description, inputSchema: t.inputSchema, annotations: { title: t.title, ...t.annotations } };
}

function listarHerramienta(t: Herramienta, ctx: ApiSession, scopes: readonly string[], moduloActivo: boolean) {
  if (!permitidaPara(t, scopes) || moduloApagado(t, moduloActivo)) return false;
  const llamada = t.armar({});
  return !ctx.efectivos || permiteRutaV1(ctx, llamada.path, llamada.method);
}

/** Módulo apagado (IA, Agenda, Pedidos): ni se lista ni se llama, haya o no política. */
function moduloApagado(t: Herramienta, moduloActivo: boolean) {
  if (!moduloActivo && HERRAMIENTAS_MODULO_IA.has(t.name)) return true;
  const op = operacionDe(t);
  return op !== null && !ofrecible(op, moduloActivo);
}

/** Las guías son de configuración: hacen falta el alcance vigente y el permiso. */
function puedeConfigurar(ctx: ApiSession, scopes: readonly string[]) {
  return scopes.includes("agent.read") && permite(ctx, "agente.configurar");
}

/** Pasa una llamada de herramienta por el handler de la API v1, con la misma llave. */
async function ejecutar(
  req: Request, ll: Llamada, interno: { cobrada: boolean; precondicion?: Precondicion },
): Promise<Response> {
  const url = new URL(ll.path.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(ll.params?.[k] ?? "")), req.url);
  for (const [k, v] of Object.entries(ll.query ?? {})) if (v !== undefined) url.searchParams.set(k, v);
  const headers = new Headers({ ...ll.headers, authorization: req.headers.get("authorization") ?? "" });
  if (ll.body !== undefined) headers.set("content-type", "application/json");
  const interna = new Request(url, {
    method: ll.method,
    headers,
    body: ll.body === undefined ? undefined : JSON.stringify(ll.body),
  });
  llamadaDelMcp.add(interna);
  if (interno.cobrada) cuotaYaCobrada.add(interna);
  if (interno.precondicion) conPrecondicion(interna, interno.precondicion);
  return ll.handler(interna, { params: Promise.resolve(ll.params ?? {}) });
}

/** Topes previos a cualquier trabajo. */
export const MAX_BYTES_PETICION = 256 * 1024;
export const MAX_LOTE = 20;

/**
 * Cada `tools/call` cuesta UNA unidad del límite de la credencial: la cobra la
 * API v1 al ejecutarse; si no llega a ella, se cobra aquí.
 */
type Cuota = { credencialId: string; cobrada: boolean };

function cobrar(cuota: Cuota): boolean {
  cuota.cobrada = true;
  return checkRateLimit(`api_v1:${cuota.credencialId}`, { windowMs: 60_000, max: LIMITE_POR_MINUTO }).allowed;
}

const sinCuota = () => textoDeError({ error: { code: "rate_limited", message: "Demasiadas peticiones; espera un minuto" } });

const errorDe = (code: string, message: string, extra: Record<string, unknown> = {}) =>
  textoDeError({ error: { code, message, ...extra } });

function entradaDe(ctx: ApiSession, t: Herramienta, ll: Llamada): Entrada | null {
  const c = ctx.credencial;
  const alcance = operacionDe(t);
  if (!c || !alcance) return null;
  return {
    origen: {
      organizationId: ctx.organizationId, userId: ctx.userId, credencial: { tipo: c.tipo, id: c.id },
      alcance, method: ll.method, path: ll.path, moduloIa: HERRAMIENTAS_MODULO_IA.has(t.name),
    },
    solicitante: c.tipo === "llave" ? `Llave de API «${c.nombre}» (…${c.pista})` : `App conectada «${c.nombre}»`,
    herramienta: t.name, titulo: t.title, llamada: ll,
  };
}

/** Deja (o lee) la solicitud; con visto bueno devuelve la precondición de la mutación. */
async function pedirConfirmacion(entrada: Entrada, resolver = resolverConfirmacion) {
  const v = await resolver(entrada);
  if (v.estado === "aprobada") return { precondicion: v.precondicion };
  const rechazo =
    v.estado === "rechazada" ? errorDe("confirmation_rejected", "La persona rechazó la acción: no se hizo nada")
    : v.estado === "saturada" ? errorDe("confirmation_limit", "Hay demasiadas confirmaciones pendientes; espera a que caduquen")
    : v.estado === "demasiado_grande" ? errorDe("payload_too_large", "La petición es demasiado grande para confirmarla")
    : errorDe(
        "confirmation_required",
        v.estado === "ya_aprobada"
          ? "No se hizo nada. Ya hay una aprobación nueva para esto: repite esta llamada sin cambiar nada."
          : "No se hizo nada todavía. Dale a la persona el enlace para que lo apruebe en el CRM y, cuando lo haya hecho, repite esta llamada sin cambiar nada.",
        { approvalUrl: `${origenInstancia()}/oauth/confirmar/${v.id}`, expiresAt: new Date(v.expira).toISOString() },
      );
  return { rechazo };
}

/** El cuerpo, sin pasar del tope aunque venga sin `content-length`. */
async function leerCuerpo(req: Request): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES_PETICION) return null;
  const lector = req.body?.getReader();
  if (!lector) return "";
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES_PETICION) {
      await lector.cancel();
      return null;
    }
    trozos.push(value);
  }
  return Buffer.concat(trozos).toString("utf8");
}

async function llamarHerramienta(
  req: Request,
  ctx: ApiSession,
  scopes: readonly string[],
  moduloActivo: boolean,
  params: unknown,
  cuota: Cuota
) {
  const p = (params ?? {}) as { name?: unknown; arguments?: unknown };
  const t = typeof p.name === "string" ? herramientaPorNombre(p.name) : undefined;
  if (!t) return { error: { code: -32602, message: `Herramienta desconocida: ${String(p.name)}` } };
  if (moduloApagado(t, moduloActivo)) {
    return { error: { code: -32001, message: "El módulo de esta herramienta no está habilitado en esta instancia" } };
  }
  const args = p.arguments && typeof p.arguments === "object" && !Array.isArray(p.arguments) ? (p.arguments as Record<string, unknown>) : {};
  for (const r of t.inputSchema.required ?? []) {
    // Un `null` explícito vale donde el esquema lo admite (p. ej. quitar un código).
    const admiteNulo = [(t.inputSchema.properties[r] as { type?: unknown } | undefined)?.type].flat().includes("null");
    if (args[r] === undefined || (args[r] === null && !admiteNulo) || args[r] === "") {
      return { result: textoDeError({ error: { code: "missing_argument", message: `Falta el argumento «${r}»` } }) };
    }
  }
  // Un tope de lista del esquema se cumple aquí: un modelo puede no leerlo, y
  // pasarlo tiene un costo (p. ej. turnos de simulación que pasan del minuto).
  for (const [nombre, def] of Object.entries(t.inputSchema.properties)) {
    const max = (def as { maxItems?: unknown }).maxItems;
    const valor = args[nombre];
    if (typeof max === "number" && Array.isArray(valor) && valor.length > max) {
      return { result: textoDeError({ error: { code: "too_many_items", message: `«${nombre}» acepta como máximo ${max} elementos por llamada; manda el resto en otra llamada` } }) };
    }
  }
  const operacion = operacionDe(t);
  if (!permitidaPara(t, scopes)) {
    return { result: textoDeError({ error: { code: "insufficient_scope", message: `Esta llave no tiene el permiso «${operacion}»` } }) };
  }

  const ll = t.armar(args);
  if (ctx.efectivos && !permiteRutaV1(ctx, ll.path, ll.method)) {
    return { result: textoDeError({ error: { code: "insufficient_scope", message: "La persona ya no tiene permiso para esta operación" } }) };
  }
  let entrada: Entrada | null = null;
  let precondicion: Precondicion | undefined;
  let cambio = false;
  const repetida = ctx.credencial !== undefined && (await yaCreado(t.name, ll, ctx.organizationId, ctx.credencial.id));
  if (!repetida && exigeConfirmacion(t.name, ll)) {
    // Primero la cuota: un 429 o un dato mal puesto no gastan ninguna aprobación.
    if (!cobrar(cuota)) return { result: sinCuota() };
    const invalido = argumentosInvalidos(t.name, ll);
    if (invalido) return { result: errorDe("invalid_body", invalido) };
    // Lo que el dominio va a rechazar no se le pide a la persona que lo apruebe.
    if (t.name === "save_ai_key") {
      const b = ll.body as { provider: AiProviderId; baseUrl?: string; token?: string };
      const destino = { provider: b.provider, baseUrl: baseUrlEfectiva(b.provider, b.baseUrl) };
      if (b.token === undefined && (await exigeLlaveNueva(ctx.organizationId, destino))) {
        const e = new AiCredentialError("llave_requerida");
        return { result: errorDe(e.code, e.message) };
      }
    }
    entrada = entradaDe(ctx, t, ll);
    if (!entrada) return { result: errorDe("confirmation_unavailable", "No se puede pedir confirmación para esta credencial") };
    const c = await pedirConfirmacion(entrada);
    if (c.rechazo) return { result: c.rechazo };
    const exigir = c.precondicion!;
    precondicion = async (tx) => {
      try {
        await exigir(tx);
      } catch (err) {
        cambio = err instanceof PrecondicionIncumplida;
        throw err;
      }
    };
  }
  const res = await ejecutar(req, ll, { cobrada: cuota.cobrada, precondicion });
  cuota.cobrada = true;
  // Cambió entre la aprobación y la escritura: no se escribió nada y se vuelve a preguntar.
  if (cambio && entrada) return { result: (await pedirConfirmacion(entrada, volverAPedir)).rechazo! };
  const cuerpo = await res.text();
  let json: unknown = null;
  try {
    json = cuerpo ? JSON.parse(cuerpo) : null;
  } catch {
    /* respuesta no JSON: se pasa como texto */
  }
  log.info("mcp", "tools/call", { herramienta: t.name, http: res.status });
  if (!res.ok) {
    return { result: textoDeError(json ?? { error: { code: `http_${res.status}`, message: cuerpo || res.statusText } }) };
  }
  const salida = ll.recortar && json !== null ? ll.recortar(json) : json;
  return {
    result: {
      content: [{ type: "text", text: salida === null ? cuerpo : JSON.stringify(salida) }],
      ...(salida && typeof salida === "object" && !Array.isArray(salida) ? { structuredContent: salida } : {}),
    },
  };
}

function textoDeError(json: unknown) {
  return { content: [{ type: "text", text: JSON.stringify(json) }], isError: true };
}

async function atender(
  req: Request,
  ctx: ApiSession,
  scopes: readonly string[],
  moduloActivo: boolean,
  credencialId: string,
  m: Mensaje
) {
  const id = m.id ?? null;
  const esNotificacion = m.id === undefined;
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") {
    return esNotificacion ? null : fallo(id, -32600, "Petición JSON-RPC inválida");
  }
  if (esNotificacion) return null; // notifications/initialized y compañía: nada que contestar.

  switch (m.method) {
    case "initialize": {
      const pedida = (m.params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
      const version = VERSIONES.find((v) => v === pedida) ?? VERSIONES[0];
      return resultado(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: SERVIDOR,
        // Sin contactos, conversaciones ni nada de configuración: instrucciones mínimas.
        instructions: !scopes.some((s) => esOperacion(s) && !["catalogo", "pedidos", "promociones"].includes(definicionDeOperacion(s).grupo))
          ? INSTRUCCIONES_COMERCIALES
          : moduloActivo
          ? INSTRUCCIONES
          : "Estás conectado al CRM FerryChat de UN negocio (llama a whoami para saber cuál). Puedes buscar contactos, leer conversaciones, mover leads, dejar notas internas, agendar citas y administrar etapas y respuestas rápidas. No puedes escribirle al cliente: eso se hace desde la Bandeja.",
      });
    }
    case "ping":
      return resultado(id, {});
    case "prompts/list":
      return resultado(id, {
        prompts: moduloActivo && puedeConfigurar(ctx, scopes) ? PROMPTS.map(({ texto: _texto, ...p }) => p) : [],
      });
    case "prompts/get": {
      if (!moduloActivo || !puedeConfigurar(ctx, scopes)) {
        return fallo(id, -32602, "El módulo de agente de IA no está habilitado en esta instancia");
      }
      const nombre = (m.params as { name?: unknown } | undefined)?.name;
      const p = PROMPTS.find((x) => x.name === nombre);
      if (!p) return fallo(id, -32602, `Prompt desconocido: ${String(nombre)}`);
      return resultado(id, {
        description: p.description,
        messages: [{ role: "user", content: { type: "text", text: p.texto } }],
      });
    }
    case "tools/list":
      return resultado(id, {
        tools: HERRAMIENTAS.filter((t) => listarHerramienta(t, ctx, scopes, moduloActivo)).map(descripcionPublica),
      });
    case "tools/call": {
      const cuota: Cuota = { credencialId, cobrada: false };
      const r = await llamarHerramienta(req, ctx, scopes, moduloActivo, m.params, cuota);
      if (!cuota.cobrada && !cobrar(cuota)) return resultado(id, sinCuota());
      return "error" in r ? fallo(id, r.error!.code, r.error!.message) : resultado(id, r.result);
    }
    default:
      return fallo(id, -32601, `Método no soportado: ${m.method}`);
  }
}

/** POST `/api/v1/mcp`. */
export async function responderMcp(req: Request): Promise<Response> {
  let auth: Awaited<ReturnType<typeof autenticarLlave>>;
  try {
    auth = await autenticarLlave(req, null, "mcp");
  } catch (err) {
    registrarErrorSeguro("[mcp] error al autenticar", err);
    return apiError(500, "internal", "Error interno");
  }
  if (auth instanceof Response) {
    // El cliente MCP necesita saber que el problema es la credencial y dónde
    // conseguir una: `resource_metadata` lo lleva a los `.well-known` de la
    // instancia y de ahí al OAuth. Solo se llega aquí con la API encendida:
    // apagada, autenticarLlave da 404.
    if (auth.status === 401) {
      const meta = `, resource_metadata="${urlMetadatosRecurso(origenInstancia())}"`;
      const caducado = req.headers.get("authorization") ? ', error="invalid_token"' : "";
      auth.headers.set("WWW-Authenticate", `Bearer realm="ferrychat"${meta}${caducado}`);
      auth.headers.set("Access-Control-Expose-Headers", "WWW-Authenticate");
      auth.headers.set("Access-Control-Allow-Origin", CORS["Access-Control-Allow-Origin"]);
    }
    return auth;
  }
  const { llave, ctx } = auth;
  const organizationId =
    (ctx as { organizationId?: string }).organizationId ?? llave.organizationId;
  const moduloActivo = organizationId
    ? await moduloAgenteActivado(organizationId)
    : false;

  const texto = await leerCuerpo(req);
  if (texto === null) {
    return Response.json(fallo(null, -32600, "Petición demasiado grande"), { status: 413 });
  }
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return Response.json(fallo(null, -32700, "El cuerpo debe ser JSON"), { status: 400 });
  }
  const lote = Array.isArray(cuerpo);
  const mensajes = (lote ? cuerpo : [cuerpo]) as Mensaje[];
  if (mensajes.length > MAX_LOTE) {
    return Response.json(fallo(null, -32600, `Un lote admite como máximo ${MAX_LOTE} mensajes`), { status: 400 });
  }
  if (mensajes.length === 0 || mensajes.some((m) => !m || typeof m !== "object")) {
    return Response.json(fallo(null, -32600, "Petición JSON-RPC inválida"), { status: 400 });
  }

  // tools/call ya cuenta contra el límite al pasar por la API v1; lo demás
  // (initialize, tools/list…) cuenta aquí para que no sea una puerta libre.
  if (mensajes.some((m) => m.method !== "tools/call" && m.id !== undefined)) {
    const general = checkRateLimit(`api_v1:${llave.id}`, { windowMs: 60_000, max: LIMITE_POR_MINUTO });
    if (!general.allowed) return limitado();
  }

  const respuestas = [];
  for (const m of mensajes) {
    try {
      const r = await atender(req, ctx, ctx.alcances ?? llave.scopes, moduloActivo, llave.id, m);
      if (r) respuestas.push(r);
    } catch (err) {
      registrarErrorSeguro("[mcp] error no controlado", err);
      respuestas.push(fallo(m.id ?? null, -32603, "Error interno"));
    }
  }
  if (respuestas.length === 0) return new Response(null, { status: 202 });
  return Response.json(lote ? respuestas : respuestas[0], { headers: { "Cache-Control": "no-store" } });
}
