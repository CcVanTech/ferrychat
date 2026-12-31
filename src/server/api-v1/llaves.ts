import { actorDe, conConstancia } from "@/server/actividad/constancia";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { type Canal } from "@/lib/permisos/catalogo";
import { ALCANCES, type Alcance } from "@/lib/permisos/operaciones";
import { alcancesConcedibles } from "@/server/permisos/ofrecibles";

/**
 * 069 — Llaves de la API pública v1 (se crean en Ajustes → API).
 *
 * Una llave es `vk_` + 40 caracteres aleatorios (240 bits). Con esa entropía
 * un sha256 sin sal basta para guardarla: no hay diccionario que probar, y
 * buscar por hash exacto evita comparar contra todas las llaves.
 */

/** Operaciones del catálogo (143) o los paquetes anteriores (`read`, `operate`…). */
export const API_SCOPES = ALCANCES;
export type ApiScope = Alcance;

export const PREFIJO_LLAVE = "vk_";

export function hashLlave(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}

export function generarLlave(): { valor: string; prefix: string; last4: string; hash: string } {
  const valor = PREFIJO_LLAVE + randomBytes(30).toString("base64url");
  return { valor, prefix: valor.slice(0, 10), last4: valor.slice(-4), hash: hashLlave(valor) };
}

/**
 * Los paquetes conservan sus reglas: `send` incluye operar, y operar o
 * configurar incluyen leer. Las operaciones sueltas no arrastran nada (143).
 */
export function normalizarScopes(scopes: readonly ApiScope[]): ApiScope[] {
  const set = new Set<ApiScope>(scopes.length ? scopes : ["read"]);
  if (set.has("send")) set.add("operate");
  if (set.has("operate") || set.has("configure")) set.add("read");
  return API_SCOPES.filter((s) => set.has(s));
}

export type LlaveVisible = {
  id: string;
  name: string;
  prefix: string;
  last4: string;
  scopes: ApiScope[];
  /** null = heredada. */
  channel: Canal | null;
  createdAt: string;
  lastUsedAt: string | null;
  requestCount: number;
};

function visible(r: typeof schema.apiKey.$inferSelect): LlaveVisible {
  return {
    id: r.id,
    name: r.name,
    prefix: r.prefix,
    last4: r.last4,
    scopes: r.scopes.filter((s): s is ApiScope => (API_SCOPES as readonly string[]).includes(s)),
    channel: r.channel,
    createdAt: r.createdAt.toISOString(),
    lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
    requestCount: r.requestCount,
  };
}

export async function listarLlaves(organizationId: string): Promise<LlaveVisible[]> {
  const rows = await getDb()
    .select()
    .from(schema.apiKey)
    .where(scoped(schema.apiKey.organizationId, organizationId, isNull(schema.apiKey.revokedAt)))
    .orderBy(desc(schema.apiKey.createdAt));
  return rows.map(visible);
}

/** Tope por organización: más llaves no es más útil, es más superficie. */
export const MAX_LLAVES = 10;

export async function crearLlave(input: {
  organizationId: string;
  userId: string;
  name: string;
  scopes: ApiScope[];
  /** 137 — Toda llave nueva es de un canal. */
  channel?: Canal;
}): Promise<{ llave: LlaveVisible; valor: string } | { error: "limite" | "sin_permisos" }> {
  // Los paquetes se normalizan UNA vez y se filtran después: volver a
  // normalizar reintroduciría `read`/`operate`, y con ellos lo apagado (143).
  const scopes = await alcancesConcedibles(input.organizationId, normalizarScopes(input.scopes));
  if (!scopes.length) return { error: "sin_permisos" };
  const activas = await listarLlaves(input.organizationId);
  if (activas.length >= MAX_LLAVES) return { error: "limite" };
  const g = generarLlave();
  const [row] = await conConstancia({ organizationId: input.organizationId, actor: actorDe(input), accion: "llave.creada" }, (tx) => tx
    .insert(schema.apiKey)
    .values({
      id: newId("apiKey"),
      organizationId: input.organizationId,
      name: input.name,
      prefix: g.prefix,
      last4: g.last4,
      hash: g.hash,
      scopes,
      channel: input.channel ?? "api",
      createdByUserId: input.userId,
    })
    .returning());
  return { llave: visible(row!), valor: g.valor };
}

export async function revocarLlave(organizationId: string, id: string, userId?: string): Promise<boolean> {
  const rows = await conConstancia<{ id: string }[]>(
    userId ? (r) => (r.length ? { organizationId, actor: actorDe({ userId }), accion: "llave.revocada" } : null) : undefined,
    (tx) => tx
    .update(schema.apiKey)
    .set({ revokedAt: new Date() })
    .where(
      scoped(schema.apiKey.organizationId, organizationId, eq(schema.apiKey.id, id), isNull(schema.apiKey.revokedAt))
    )
    .returning({ id: schema.apiKey.id }));
  return rows.length > 0;
}

/** La llave viva de un valor presentado, o null. No mira la organización. */
export async function llavePorValor(valor: string) {
  if (!valor.startsWith(PREFIJO_LLAVE) || valor.length < 20 || valor.length > 100) return null;
  const rows = await getDb()
    .select()
    .from(schema.apiKey)
    .where(and(
      eq(schema.apiKey.hash, hashLlave(valor)),
      isNull(schema.apiKey.revokedAt),
      // 129 — Con contraseña temporal sin cambiar, su llave tampoco opera.
      sql`not exists (select 1 from ${schema.user} where ${schema.user.id} = ${schema.apiKey.createdByUserId} and ${schema.user.mustChangePassword})`,
    ))
    .limit(1);
  return rows[0] ?? null;
}
