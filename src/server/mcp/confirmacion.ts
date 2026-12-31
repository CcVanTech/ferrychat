import { createHash, randomBytes } from "node:crypto";
import { count, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret, encryptSecret, huellaConClave, SecretoIlegibleError } from "@/lib/crypto";
import { AI_PROVIDERS, baseUrlSinSecretos, type AiProviderId } from "@/lib/ai/presets";
import { bloquearCredencialIa } from "@/server/ai/credentials";
import { herramientasEfectivas, ROLES, type ClaveRol } from "@/lib/agent-roles";
import type { Ejecutor } from "@/server/actividad/constancia";
import { PrecondicionIncumplida, type Precondicion } from "@/server/peticion-interna";
import { altaHecha, claveIdempotenciaSchema } from "@/server/api-v1/idempotencia";
import { precioSchema } from "@/server/api-v1/comercial-escritura";
import { crearPromoSchema, editarPromoSchema } from "@/server/promos-http";
import { promoPorId } from "@/server/promos";
import { presetSchema } from "@/server/http/agent-preset";
import { putSchema as perfilSchema } from "@/server/http/agent-profile";
import { aiSettingsPutSchema, baseUrlEfectiva } from "@/server/ai/settings";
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
 * Vive en Postgres (`mcp_confirmation`): sobrevive reinicios y sirve a varios
 * procesos. Caduca a los 10 minutos por el reloj de Postgres —también si se
 * esperó un bloqueo— y se borra al gastarse.
 */

export const VIDA_CONFIRMACION_MS = 10 * 60_000;
export const MAX_POR_CREDENCIAL = 20;
export const MAX_EN_TOTAL = 200;
/** Caracteres de la petición: cabe cualquier campo legítimo del agente. */
export const MAX_PETICION = 32_000;

/** Campos del perfil del agente que cambian cómo (o si) le contesta a todos los clientes. */
const CAMPOS_SENSIBLES_DEL_AGENTE = ["instructions", "escalationRules", "enabled"] as const;

const SIEMPRE = new Set([
  "delete_knowledge", "delete_pipeline_stage", "delete_quick_reply", "load_role", "save_ai_key",
  // 143 — Cambian lo que se le cobra a los clientes.
  "update_product_price", "create_promotion", "update_promotion",
]);

export function exigeConfirmacion(herramienta: string, llamada: Llamada): boolean {
  if (SIEMPRE.has(herramienta)) return true;
  if (herramienta !== "update_agent_config") return false;
  const body = (llamada.body ?? {}) as Record<string, unknown>;
  return CAMPOS_SENSIBLES_DEL_AGENTE.some((c) => c in body);
}

/**
 * 143 — Un alta ya hecha por ESTA credencial, con la misma clave y el mismo
 * cuerpo, no escribe nada al repetirse: devuelve su recibo sin pedir otra
 * aprobación. Permisos y credencial se comprueban igual en cada llamada.
 */
export async function yaCreado(
  herramienta: string, l: Llamada, organizationId: string, credentialId: string,
): Promise<boolean> {
  if (herramienta !== "create_promotion") return false;
  const cuerpo = crearPromoSchema.safeParse(l.body);
  const clave = claveIdempotenciaSchema.safeParse(l.headers?.["idempotency-key"]);
  return cuerpo.success && clave.success &&
    altaHecha({ organizationId, credentialId, operacion: "promotions.create", clave: clave.data, cuerpo: cuerpo.data });
}

/** Los mismos esquemas con los que la API valida al ejecutar. */
const CUERPOS: Record<string, z.ZodType> = {
  update_agent_config: perfilSchema,
  load_role: presetSchema,
  save_ai_key: aiSettingsPutSchema,
  update_product_price: precioSchema,
  create_promotion: crearPromoSchema,
  update_promotion: editarPromoSchema,
};
const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/, "Id inválido");

/** null = se puede retener; si no, por qué no. */
export function argumentosInvalidos(herramienta: string, l: Llamada): string | null {
  for (const valor of [...Object.values(l.params ?? {}), ...Object.values(l.query ?? {})]) {
    if (valor !== undefined && !idSchema.safeParse(valor).success) return "Id inválido";
  }
  if (l.query?.moveTo && l.query.moveTo === l.params?.id) return "La etapa destino es la que se borra";
  if (APROBADAS_POR_CLAVE.has(herramienta) && !claveIdempotenciaSchema.safeParse(claveDeAlta(l)).success) {
    return "idempotencyKey: de 8 a 100 letras, números, _ o -";
  }
  const esquema = CUERPOS[herramienta];
  if (!esquema) return null;
  const r = esquema.safeParse(l.body ?? {});
  return r.success ? null : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}

type Peticion = {
  params: Record<string, string>; query: Record<string, string | undefined>; body: Record<string, unknown>;
  /** Clave de idempotencia del alta que se aprueba. */
  alta?: string;
};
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

function canonico(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonico);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonico((v as Record<string, unknown>)[k])]));
}

const enCanonico = (v: unknown) => JSON.stringify(canonico(v));
const sha = (v: unknown) => createHash("sha256").update(enCanonico(v)).digest("hex");

/** La clave de un alta: la aprobación es de ESA creación, no de cualquiera con el mismo cuerpo. */
const claveDeAlta = (l: Llamada) => l.headers?.["idempotency-key"];
/** Herramientas cuya aprobación solo vale ligada a la clave. */
const APROBADAS_POR_CLAVE = new Set(["create_promotion"]);

// Sin clave, `alta` queda fuera del JSON: las huellas de lo demás no cambian.
const enBruto = (herramienta: string, l: Llamada) => ({
  herramienta, method: l.method, path: l.path, params: l.params ?? {}, query: l.query ?? {}, body: l.body ?? null,
  alta: claveDeAlta(l),
});

/** Con clave: la petición puede llevar la llave de IA y la base no debe permitir adivinarla. */
export const huellaDe = (herramienta: string, l: Llamada): string =>
  huellaConClave("mcp-confirmacion", enCanonico(enBruto(herramienta, l)));

const tapar = (v: unknown) => (typeof v === "string" && v.length >= 12 ? `••••${v.slice(-4)}` : "••••");
/** Lo que se enseña y se guarda de una petición: sin la llave y con el destino efectivo saneado. */
function cuerpoVisible(herramienta: string, l: Llamada): Record<string, unknown> {
  const body = { ...((l.body ?? {}) as Record<string, unknown>) };
  if ("token" in body) body.token = tapar(body.token);
  const escrita = typeof body.baseUrl === "string" ? body.baseUrl : undefined;
  if (herramienta === "save_ai_key" && AI_PROVIDERS.includes(body.provider as AiProviderId)) {
    body.baseUrl = baseUrlSinSecretos(baseUrlEfectiva(body.provider as AiProviderId, escrita));
  } else if (escrita !== undefined) {
    body.baseUrl = baseUrlSinSecretos(escrita);
  }
  return body;
}
const enTexto = (v: unknown) =>
  v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0)
    ? "(vacío)"
    : typeof v === "string" ? v : Array.isArray(v) ? v.join(", ") : JSON.stringify(v);

const ETIQUETAS: Record<string, string> = {
  instructions: "Instrucciones", escalationRules: "Reglas de escalado", enabled: "Agente encendido",
  name: "Nombre", tone: "Tono", greeting: "Saludo", tools: "Herramientas", reactivateAfterHours: "Vuelve sola (horas)",
  role: "Rol", provider: "Proveedor", model: "Modelo", baseUrl: "Dirección del proveedor", token: "Llave de IA",
  id: "Identificador", moveTo: "Etapa destino",
  code: "Código", description: "Descripción", kind: "Tipo", percentBps: "Descuento (puntos base)",
  fixedValueMinor: "Monto fijo (centavos)", priceMinor: "Precio (centavos)", taxRateBps: "IVA (puntos base)",
  appliesToAll: "Aplica a todo", itemIds: "Productos", active: "Activa", validFrom: "Desde", validTo: "Hasta",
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

  if (herramienta === "update_product_price" && id) {
    const t = schema.inventoryItem;
    const f = await fila(db.select().from(t).where(scoped(t.organizationId, organizationId, eq(t.id, id))));
    if (f) {
      detalle.push(
        { etiqueta: "Producto", valor: `${f.name} (${f.sku})` },
        { etiqueta: "Precio (ahora, centavos)", valor: enTexto(f.priceMinor) },
        { etiqueta: "IVA (ahora, puntos base)", valor: enTexto(f.taxRateBps) },
      );
    }
  }
  if (herramienta === "update_promotion" && id) {
    const f = await promoPorId(db, organizationId, id, bloquear);
    if (f) {
      detalle.push({ etiqueta: "Promoción", valor: f.description || (f.origin === "automatica" ? "Automática" : f.code) });
      for (const c of Object.keys(p.body)) {
        if (c in f) detalle.push({ etiqueta: `${etiqueta(c)} (ahora)`, valor: enTexto((f as Record<string, unknown>)[c]) });
      }
      // Cualquier otro cambio de la promoción también invalida lo aprobado.
      return { detalle, sello: f.updatedAt };
    }
  }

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
    // Puede no haber fila todavía: el mismo bloqueo que toman quienes la escriben.
    if (bloquear) await bloquearCredencialIa(db, organizationId);
    const t = schema.aiCredentials;
    const f = await fila(db.select().from(t).where(scoped(t.organizationId, organizationId)));
    if (f) {
      detalle.push({ etiqueta: "Proveedor de IA (ahora)", valor: `${f.provider} · ${f.model}\n${baseUrlSinSecretos(f.baseUrl)}\n••••${f.tokenLast4}` });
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
  /** Solo al volver a pedir: hay una aprobación nueva y no se toca. */
  | { estado: "ya_aprobada"; id: string; expira: number }
  | { estado: "saturada" }
  | { estado: "demasiado_grande" };

export type Entrada = {
  origen: Origen;
  solicitante: string;
  herramienta: string;
  titulo: string;
  llamada: Llamada;
};

type Fila = typeof schema.mcpConfirmation.$inferSelect;
type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
const t = schema.mcpConfirmation;

/**
 * `null` si ya no se puede abrir (se cambió `ENCRYPTION_KEY`) o si es una
 * solicitud de alta anterior a que se ligaran a su clave: vale como caducada.
 */
function peticionDe(f: Fila): Peticion | null {
  try {
    const p = JSON.parse(decryptSecret({ cipher: f.requestCipher, iv: f.requestIv, tag: f.requestTag })) as Peticion;
    return APROBADAS_POR_CLAVE.has(f.tool) && !p.alta ? null : p;
  } catch (err) {
    if (err instanceof SecretoIlegibleError) return null;
    throw err;
  }
}

function solicitudDeFila(f: Fila): Solicitud | null {
  const peticion = peticionDe(f);
  if (!peticion) return null;
  return {
    id: f.id,
    organizationId: f.organizationId,
    userId: f.userId,
    credencialId: f.credentialId,
    origen: {
      organizationId: f.organizationId, userId: f.userId,
      credencial: { tipo: f.credentialType, id: f.credentialId }, ...f.origin,
    },
    solicitante: f.requester,
    herramienta: f.tool,
    titulo: f.title,
    huella: f.fingerprint,
    peticion,
    estado: f.state,
    ...(f.approvedVersion ? { versionAprobada: f.approvedVersion } : {}),
    ...(f.changed ? { cambioDesdeLaVista: true } : {}),
    expira: f.expiresAt.getTime(),
  };
}

const contar = async (tx: Tx, ...donde: Parameters<typeof scoped>) =>
  (await tx.select({ n: count() }).from(t).where(scoped(...donde)))[0]!.n;

/**
 * El reloj de Postgres en el instante de evaluarlo (`now()` es la hora en que
 * empezó la transacción). `expires_at` no lleva zona y guarda UTC.
 */
const AHORA = sql`(clock_timestamp() at time zone 'UTC')`;
const vigente = () => gt(t.expiresAt, AHORA);

async function hayCupo(tx: Tx, organizationId: string, credencialId: string) {
  return (await contar(tx, t.organizationId, organizationId, eq(t.credentialId, credencialId))) < MAX_POR_CREDENCIAL &&
    (await contar(tx, t.organizationId, organizationId)) < MAX_EN_TOTAL;
}

/** Lo cifrado con una clave anterior no se puede aprobar ni gastar: se borra. */
async function borrarIlegibles(tx: Tx, organizationId: string) {
  const filas = await tx.select().from(t).where(scoped(t.organizationId, organizationId));
  const ids = filas.filter((f) => !peticionDe(f)).map((f) => f.id);
  if (ids.length) await tx.delete(t).where(scoped(t.organizationId, organizationId, inArray(t.id, ids)));
}

/**
 * Qué hacer con esta llamada. Una aprobación (o un rechazo) se gasta al
 * leerla: ejecutar dos veces pide dos aprobaciones. Todo va en una transacción
 * con un bloqueo por negocio, así que dos llamadas simultáneas —del mismo
 * proceso o de otro— no comparten un visto bueno ni se saltan los topes.
 */
export const resolverConfirmacion = (input: Entrada) => atender(input, true);

/**
 * Lo aprobado cambió antes de escribir: se pide otra vez SIN gastar nada. Si
 * entretanto alguien ya aprobó una nueva, queda para la siguiente llamada.
 */
export const volverAPedir = (input: Entrada) => atender(input, false);

async function atender(input: Entrada, consumir: boolean): Promise<Veredicto> {
  const bruto = enBruto(input.herramienta, input.llamada);
  if (JSON.stringify(bruto).length > MAX_PETICION) return { estado: "demasiado_grande" };
  const huella = huellaDe(input.herramienta, input.llamada);
  const { organizationId, userId, credencial } = input.origen;

  return getDb().transaction(async (tx): Promise<Veredicto> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`mcp-confirmacion:${organizationId}`}, 0))`);
    const laMisma = scoped(
      t.organizationId, organizationId,
      eq(t.credentialId, credencial.id), eq(t.userId, userId), eq(t.fingerprint, huella),
    );
    let [previa] = await tx.select().from(t).where(laMisma).for("update");
    // Después de tomarla: la espera pudo cruzar el vencimiento.
    const caducadas = await tx.delete(t)
      .where(scoped(t.organizationId, organizationId, lte(t.expiresAt, AHORA))).returning({ id: t.id });
    if (caducadas.some((c) => c.id === previa?.id)) previa = undefined;
    const espera = (f: Fila, estado: "pendiente" | "ya_aprobada") =>
      ({ estado, id: f.id, expira: f.expiresAt.getTime() });
    if (previa?.state === "pendiente") return espera(previa, "pendiente");
    if (previa && !consumir) {
      return previa.state === "rechazada" ? { estado: "rechazada" } : espera(previa, "ya_aprobada");
    }
    if (previa) {
      // Consumo: solo quien borra la fila se la lleva, y solo si sigue viva al borrarla.
      const [gastada] = await tx.delete(t).where(scoped(t.organizationId, organizationId, eq(t.id, previa.id), vigente()))
        .returning();
      if (gastada?.state === "rechazada") return { estado: "rechazada" };
      const solicitud = gastada ? solicitudDeFila(gastada) : null;
      if (solicitud) {
        return {
          estado: "aprobada",
          precondicion: async (mutacion) => {
            if ((await vistaDe(solicitud, mutacion, true)).version !== solicitud.versionAprobada) {
              throw new PrecondicionIncumplida();
            }
          },
        };
      }
      // Caducó o ya no se puede abrir: se descarta y se pide de nuevo.
      await tx.delete(t).where(scoped(t.organizationId, organizationId, eq(t.id, previa.id)));
    }
    if (!(await hayCupo(tx, organizationId, credencial.id))) {
      await borrarIlegibles(tx, organizationId);
      if (!(await hayCupo(tx, organizationId, credencial.id))) return { estado: "saturada" };
    }
    const peticion: Peticion = {
      params: input.llamada.params ?? {}, query: input.llamada.query ?? {},
      body: cuerpoVisible(input.herramienta, input.llamada),
      alta: claveDeAlta(input.llamada),
    };
    const cifrada = encryptSecret(JSON.stringify(peticion));
    const id = randomBytes(24).toString("base64url");
    const { alcance, method, path, moduloIa } = input.origen;
    const [creada] = await tx.insert(t).values({
      id, organizationId, userId,
      credentialType: credencial.tipo, credentialId: credencial.id,
      requester: input.solicitante, tool: input.herramienta, title: input.titulo,
      fingerprint: huella, origin: { alcance, method, path, moduloIa },
      requestCipher: cifrada.cipher, requestIv: cifrada.iv, requestTag: cifrada.tag,
      changed: !consumir,
      expiresAt: sql`${AHORA} + make_interval(secs => ${VIDA_CONFIRMACION_MS / 1000})`,
    }).returning({ expiresAt: t.expiresAt });
    return { estado: "pendiente", id, expira: creada!.expiresAt.getTime() };
  });
}

const laDe = (id: string, organizationId: string, userId: string) =>
  scoped(t.organizationId, organizationId, eq(t.id, id), eq(t.userId, userId), vigente());

/** La solicitud, solo para la persona dueña de la credencial que la originó. */
export async function solicitudDe(id: string, organizationId: string, userId: string) {
  const [f] = await getDb().select().from(t).where(laDe(id, organizationId, userId)).limit(1);
  return f ? solicitudDeFila(f) : null;
}

/** Para la pantalla: nada se lee del negocio si quien lo pidió ya no puede hacerlo. */
export async function consultar(id: string, organizationId: string, userId: string) {
  const s = await solicitudDe(id, organizationId, userId);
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
  const s = await solicitudDe(id, organizationId, userId);
  if (!s || s.estado !== "pendiente") return { resultado: "no_existe" };
  if (!(await sigueVigente(s.origen))) return { resultado: "sin_acceso" };
  const vista = aprobar ? await vistaDe(s) : null;
  // Leer pudo tardar y quien lo pidió, perder el acceso.
  if (!(await sigueVigente(s.origen))) return { resultado: "sin_acceso" };
  const cambio = vista !== null && vista.version !== version;
  const estado = aprobar ? "aprobada" : "rechazada";
  // Primero la fila y después el reloj: la espera pudo cruzar el vencimiento, y
  // nada se asigna si otra decisión llegó antes.
  const hecha = await getDb().transaction(async (tx) => {
    const pendiente = scoped(t.organizationId, organizationId, eq(t.id, id), eq(t.userId, userId), eq(t.state, "pendiente"));
    await tx.select({ id: t.id }).from(t).where(pendiente).for("update");
    const [fila] = await tx
      .update(t)
      .set(cambio ? { changed: true } : { state: estado, ...(vista ? { approvedVersion: vista.version } : {}) })
      .where(scoped(t.organizationId, organizationId, laDe(id, organizationId, userId), eq(t.state, "pendiente")))
      .returning({ id: t.id });
    return fila;
  });
  if (!hecha) return { resultado: "no_existe" };
  return { resultado: cambio ? "cambio" : estado, herramienta: s.herramienta };
}
