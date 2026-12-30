import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { herramientasEfectivas, ROLES, type ClaveRol } from "@/lib/agent-roles";
import type { Ejecutor } from "@/server/actividad/constancia";
import { PrecondicionIncumplida, type Precondicion } from "@/server/peticion-interna";
import { presetSchema } from "@/server/http/agent-preset";
import { putSchema as perfilSchema } from "@/server/http/agent-profile";
import { aiSettingsPutSchema } from "@/server/ai/settings";
import { leerBorradoDeEtapa } from "@/server/pipeline/borrado-etapa";
import type { Llamada } from "./herramientas";
import { sigueVigente, type Origen } from "./vigencia";

/**
 * 137 — Confirmación humana de las acciones sensibles del MCP.
 *
 * El modelo no puede confirmar nada: no hay argumento ni token que se lo
 * permita. La primera llamada deja una solicitud pendiente y devuelve un
 * enlace; la persona dueña de la credencial la aprueba en el CRM con SU sesión;
 * la misma llamada, repetida, se ejecuta una sola vez.
 *
 * La solicitud queda atada a la credencial y a la petición exacta (método,
 * ruta, query y cuerpo). La aprobación queda atada además al estado que la
 * persona VIO: la mutación lo vuelve a leer con las filas bloqueadas, dentro de
 * su misma transacción, y si cambió no escribe nada.
 *
 * Vive en memoria (un proceso por instancia) y caduca: un reinicio la pierde y
 * hay que volver a pedirla, nunca al revés.
 */

export const VIDA_CONFIRMACION_MS = 10 * 60_000;
export const MAX_POR_CREDENCIAL = 20;
export const MAX_EN_TOTAL = 200;
/** Caracteres de la petición: cabe cualquier campo legítimo del agente. */
export const MAX_PETICION = 32_000;

/** Campos del perfil del agente que cambian cómo (o si) le contesta a todos los clientes. */
const CAMPOS_SENSIBLES_DEL_AGENTE = ["instructions", "escalationRules", "enabled"] as const;

const SIEMPRE = new Set(["delete_knowledge", "delete_pipeline_stage", "delete_quick_reply", "load_role", "save_ai_key"]);

export function exigeConfirmacion(herramienta: string, llamada: Llamada): boolean {
  if (SIEMPRE.has(herramienta)) return true;
  if (herramienta !== "update_agent_config") return false;
  const body = (llamada.body ?? {}) as Record<string, unknown>;
  return CAMPOS_SENSIBLES_DEL_AGENTE.some((c) => c in body);
}

/** Los mismos esquemas con los que la API valida al ejecutar. */
const CUERPOS: Record<string, z.ZodType> = {
  update_agent_config: perfilSchema,
  load_role: presetSchema,
  save_ai_key: aiSettingsPutSchema,
};
const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/, "Id inválido");

/** null = se puede retener; si no, por qué no. */
export function argumentosInvalidos(herramienta: string, l: Llamada): string | null {
  for (const valor of [...Object.values(l.params ?? {}), ...Object.values(l.query ?? {})]) {
    if (valor !== undefined && !idSchema.safeParse(valor).success) return "Id inválido";
  }
  if (l.query?.moveTo && l.query.moveTo === l.params?.id) return "La etapa destino es la que se borra";
  const esquema = CUERPOS[herramienta];
  if (!esquema) return null;
  const r = esquema.safeParse(l.body ?? {});
  return r.success ? null : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}

type Peticion = { params: Record<string, string>; query: Record<string, string | undefined>; body: Record<string, unknown> };
export type Detalle = { etiqueta: string; valor: string }[];

export type Solicitud = {
  id: string;
  organizationId: string;
  userId: string;
  credencialId: string;
  origen: Origen;
  /** Quién lo pide, como lo lee la persona. */
  solicitante: string;
  herramienta: string;
  titulo: string;
  huella: string;
  /** Sin secretos: la llave de IA ya va tapada. */
  peticion: Peticion;
  estado: "pendiente" | "aprobada" | "rechazada";
  /** Versión del detalle que la persona aprobó. */
  versionAprobada?: string;
  cambioDesdeLaVista?: boolean;
  expira: number;
};

// En `globalThis`: la ruta del MCP y la pantalla de aprobación se compilan en
// módulos distintos y tienen que ver las mismas solicitudes.
const global_ = globalThis as typeof globalThis & { __ferrychatConfirmaciones?: Map<string, Solicitud> };
const solicitudes = (global_.__ferrychatConfirmaciones ??= new Map<string, Solicitud>());

function limpiar(ahora: number) {
  for (const [id, s] of solicitudes) if (s.expira <= ahora) solicitudes.delete(id);
}

function canonico(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonico);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonico((v as Record<string, unknown>)[k])]));
}

const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(canonico(v))).digest("hex");

const enBruto = (herramienta: string, l: Llamada) => ({
  herramienta, method: l.method, path: l.path, params: l.params ?? {}, query: l.query ?? {}, body: l.body ?? null,
});

export const huellaDe = (herramienta: string, l: Llamada): string => sha(enBruto(herramienta, l));

const tapar = (v: unknown) => (typeof v === "string" && v.length >= 12 ? `••••${v.slice(-4)}` : "••••");
const enTexto = (v: unknown) =>
  v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0)
    ? "(vacío)"
    : typeof v === "string" ? v : Array.isArray(v) ? v.join(", ") : JSON.stringify(v);

const ETIQUETAS: Record<string, string> = {
  instructions: "Instrucciones", escalationRules: "Reglas de escalado", enabled: "Agente encendido",
  name: "Nombre", tone: "Tono", greeting: "Saludo", tools: "Herramientas", reactivateAfterHours: "Vuelve sola (horas)",
  role: "Rol", provider: "Proveedor", model: "Modelo", baseUrl: "Dirección del proveedor", token: "Llave de IA",
  id: "Identificador", moveTo: "Etapa destino",
};
const etiqueta = (k: string) => ETIQUETAS[k] ?? k;

type Estado = { detalle: Detalle; /** Lo que cuenta para la versión pero no se enseña. */ sello?: unknown };
type Que = Pick<Solicitud, "organizationId" | "herramienta" | "peticion">;

/**
 * Lo que hay HOY y se va a borrar o reemplazar. Con `bloquear`, las filas
 * quedan tomadas hasta que termine la transacción que va a escribir.
 */
async function estadoActual(db: Ejecutor, s: Que, bloquear: boolean): Promise<Estado> {
  const { organizationId, herramienta, peticion: p } = s;
  const id = p.params.id;
  const detalle: Detalle = [];
  const fila = async <T>(q: { limit: (n: number) => PromiseLike<T[]> & { for: (m: "update") => PromiseLike<T[]> } }) => {
    const consulta = q.limit(1);
    return (await (bloquear ? consulta.for("update") : consulta))[0];
  };

  if (herramienta === "delete_knowledge" && id) {
    const t = schema.kbEntry;
    const f = await fila(db.select().from(t).where(scoped(t.organizationId, organizationId, eq(t.id, id))));
    if (f) detalle.push({ etiqueta: "Se borra del conocimiento", valor: f.question ? `${f.question}\n${f.answer ?? ""}` : (f.content ?? "") });
  }
  if (herramienta === "delete_quick_reply" && id) {
    const t = schema.quickReply;
    const f = await fila(db.select().from(t).where(scoped(t.organizationId, organizationId, eq(t.id, id))));
    if (f) detalle.push({ etiqueta: "Se borra la respuesta rápida", valor: `/${f.atajo}\n${f.texto}` });
  }
  if (herramienta === "delete_pipeline_stage" && id) return estadoDeEtapa(db, organizationId, id, p.query.moveTo, bloquear);

  if (herramienta === "update_agent_config" || herramienta === "load_role") {
    const t = schema.agentProfile;
    const f = await fila(db.select().from(t).where(scoped(t.organizationId, organizationId)));
    const campos = herramienta === "load_role"
      ? ["role", "instructions", "escalationRules", "tools"]
      : Object.keys(p.body);
    const actual: Record<string, unknown> = f ? { ...f, tools: herramientasEfectivas(f.tools) } : {};
    for (const c of campos) detalle.push({ etiqueta: `${etiqueta(c)} (ahora)`, valor: enTexto(actual[c]) });
    if (herramienta === "load_role") {
      const rol = ROLES[p.body.role as ClaveRol];
      detalle.push(
        { etiqueta: "Instrucciones (quedarán)", valor: enTexto(rol.instrucciones) },
        { etiqueta: "Reglas de escalado (quedarán)", valor: enTexto(rol.reglasDeEscalado) },
        { etiqueta: "Herramientas (quedarán)", valor: enTexto([...rol.herramientas]) },
      );
    }
  }
  if (herramienta === "save_ai_key") {
    // Puede no haber fila todavía: se toma la del negocio para que nadie la cree en medio.
    if (bloquear) {
      const o = schema.organization;
      await db.select({ id: o.id }).from(o).where(eq(o.id, organizationId)).for("update");
    }
    const t = schema.aiCredentials;
    const f = await fila(db.select().from(t).where(scoped(t.organizationId, organizationId)));
    if (f) {
      detalle.push({ etiqueta: "Proveedor de IA (ahora)", valor: `${f.provider} · ${f.model}\n${f.baseUrl}\n••••${f.tokenLast4}` });
      return { detalle, sello: f.tokenIv };
    }
  }
  return { detalle };
}

/** Borrar una etapa también mueve sus tarjetas: se leen (y se toman) como en el borrado. */
async function estadoDeEtapa(
  db: Ejecutor, organizationId: string, stageId: string, destino: string | undefined, bloquear: boolean,
): Promise<Estado> {
  const r = await leerBorradoDeEtapa(db, organizationId, stageId, destino, bloquear);
  const detalle: Detalle = [];
  if (r.origen) detalle.push({ etiqueta: "Se borra la etapa", valor: r.origen.name });
  detalle.push({ etiqueta: "Tarjetas que se mueven", valor: String(r.tarjetas.length) });
  if (r.destino) {
    const efecto = r.destino.kind === "lost" ? " (quedarán como perdidas)" : r.destino.kind === "won" ? " (quedarán como ganadas)" : "";
    detalle.push({ etiqueta: "Pasan a", valor: `${r.destino.name}${efecto}` });
  }
  return { detalle, sello: r.tarjetas };
}

/** Lo que la persona lee antes de decidir, con su versión. */
export async function vistaDe(s: Que, db: Ejecutor = getDb() as unknown as Ejecutor, bloquear = false) {
  const actual = await estadoActual(db, s, bloquear);
  const pedido = [
    ...Object.entries(s.peticion.params),
    ...Object.entries(s.peticion.query).filter(([, v]) => v !== undefined),
    ...Object.entries(s.peticion.body),
  ].map(([k, v]) => ({ etiqueta: etiqueta(k), valor: enTexto(v) }));
  const detalle = [...actual.detalle, ...pedido];
  return { detalle, version: sha({ detalle, sello: actual.sello ?? null }) };
}

export type Veredicto =
  | { estado: "aprobada"; precondicion: Precondicion }
  | { estado: "rechazada" }
  | { estado: "pendiente"; id: string; expira: number }
  | { estado: "saturada" }
  | { estado: "demasiado_grande" };

export type Entrada = {
  origen: Origen;
  solicitante: string;
  herramienta: string;
  titulo: string;
  llamada: Llamada;
  /** La aprobación anterior ya no valió porque el estado cambió. */
  cambio?: boolean;
};

/**
 * Qué hacer con esta llamada. Una aprobación (o un rechazo) se gasta al
 * leerla: ejecutar dos veces pide dos aprobaciones. Todo ocurre sin esperas,
 * así que dos llamadas simultáneas no comparten un visto bueno.
 */
export function resolverConfirmacion(input: Entrada, ahora = Date.now()): Veredicto {
  limpiar(ahora);
  const bruto = enBruto(input.herramienta, input.llamada);
  if (JSON.stringify(bruto).length > MAX_PETICION) return { estado: "demasiado_grande" };
  const huella = sha(bruto);
  const { organizationId, userId, credencial } = input.origen;
  const previa = [...solicitudes.values()].find((s) =>
    s.organizationId === organizationId && s.credencialId === credencial.id && s.userId === userId && s.huella === huella);
  if (previa?.estado === "pendiente") return { estado: "pendiente", id: previa.id, expira: previa.expira };
  if (previa) {
    solicitudes.delete(previa.id);
    if (previa.estado === "rechazada") return { estado: "rechazada" };
    return {
      estado: "aprobada",
      precondicion: async (tx) => {
        if ((await vistaDe(previa, tx, true)).version !== previa.versionAprobada) throw new PrecondicionIncumplida();
      },
    };
  }
  const mias = [...solicitudes.values()].filter((s) => s.credencialId === credencial.id).length;
  if (mias >= MAX_POR_CREDENCIAL || solicitudes.size >= MAX_EN_TOTAL) return { estado: "saturada" };
  const body = { ...((input.llamada.body ?? {}) as Record<string, unknown>) };
  if ("token" in body) body.token = tapar(body.token);
  const id = randomBytes(24).toString("base64url");
  const expira = ahora + VIDA_CONFIRMACION_MS;
  solicitudes.set(id, {
    id, huella, expira, estado: "pendiente",
    organizationId, userId, credencialId: credencial.id, origen: input.origen,
    solicitante: input.solicitante, herramienta: input.herramienta, titulo: input.titulo,
    peticion: { params: input.llamada.params ?? {}, query: input.llamada.query ?? {}, body },
    ...(input.cambio ? { cambioDesdeLaVista: true } : {}),
  });
  return { estado: "pendiente", id, expira };
}

/** La solicitud, solo para la persona dueña de la credencial que la originó. */
export function solicitudDe(id: string, organizationId: string, userId: string, ahora = Date.now()) {
  limpiar(ahora);
  const s = solicitudes.get(id);
  return s && s.organizationId === organizationId && s.userId === userId ? s : null;
}

/** Para la pantalla: nada se lee del negocio si quien lo pidió ya no puede hacerlo. */
export async function consultar(id: string, organizationId: string, userId: string) {
  const s = solicitudDe(id, organizationId, userId);
  if (!s) return null;
  if (!(await sigueVigente(s.origen))) return { acceso: false as const };
  return { acceso: true as const, solicitud: s, vista: s.estado === "pendiente" ? await vistaDe(s) : null };
}

/**
 * La decisión de la persona. Exige que quien lo pidió siga pudiendo; para
 * aprobar, además, que lo que hay ahora sea lo que vio (`version`).
 */
export async function decidir(
  id: string, organizationId: string, userId: string, aprobar: boolean, version?: string,
): Promise<{ resultado: "aprobada" | "rechazada" | "cambio" | "no_existe" | "sin_acceso"; herramienta?: string }> {
  const s = solicitudDe(id, organizationId, userId);
  if (!s || s.estado !== "pendiente") return { resultado: "no_existe" };
  if (!(await sigueVigente(s.origen))) return { resultado: "sin_acceso" };
  const vista = aprobar ? await vistaDe(s) : null;
  // Último `await`: leer pudo tardar y quien lo pidió, perder el acceso.
  if (!(await sigueVigente(s.origen))) return { resultado: "sin_acceso" };
  // Desde aquí, sin esperas: nada se asigna si otra decisión (o la caducidad) llegó antes.
  if (solicitudDe(id, organizationId, userId) !== s || s.estado !== "pendiente") return { resultado: "no_existe" };
  if (vista) {
    if (vista.version !== version) {
      s.cambioDesdeLaVista = true;
      return { resultado: "cambio", herramienta: s.herramienta };
    }
    s.versionAprobada = vista.version;
  }
  s.estado = aprobar ? "aprobada" : "rechazada";
  return { resultado: s.estado, herramienta: s.herramienta };
}
