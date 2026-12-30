import { sql } from "drizzle-orm";
import { anotar, type Constancia, type Ejecutor } from "@/server/actividad/constancia";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import type { Precondicion } from "@/server/peticion-interna";
import { esElDestinoGuardado, last4, mismoDestinoIa, type AiProviderId, type AiStatus, type DestinoIa } from "@/lib/ai/presets";

/**
 * La credencial del proveedor de IA de la organización (puerto de
 * `ai_credentials` de Vocero Cloud, issue #85).
 *
 * Mismo patrón que `server/whatsapp/credentials.ts`: cifrado AES-256-GCM en
 * reposo y hacia fuera solo los últimos 4 caracteres. La resolución «la fila
 * manda, el entorno es respaldo» vive en `lib/ai/provider.ts`; aquí solo la
 * fila.
 */

/** Lo que puede salir hacia el cliente. NUNCA incluye el token. */
export type AiCredentialPublic = {
  provider: AiProviderId;
  baseUrl: string;
  model: string;
  tokenLast4: string;
  status: AiStatus;
  statusReason: string | null;
  statusChangedAt: Date | null;
  updatedAt: Date;
};

/** Para el adaptador: la misma fila con el token en claro. */
export type AiCredentialSecret = AiCredentialPublic & { token: string };

type Row = typeof schema.aiCredentials.$inferSelect;

function toPublic(row: Row): AiCredentialPublic {
  return {
    provider: row.provider,
    baseUrl: row.baseUrl,
    model: row.model,
    tokenLast4: row.tokenLast4,
    status: row.status,
    statusReason: row.statusReason,
    statusChangedAt: row.statusChangedAt,
    updatedAt: row.updatedAt,
  };
}

async function rowDe(organizationId: string): Promise<Row | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.aiCredentials)
    .where(scoped(schema.aiCredentials.organizationId, organizationId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getAiCredentialPublic(
  organizationId: string
): Promise<AiCredentialPublic | null> {
  const row = await rowDe(organizationId);
  return row ? toPublic(row) : null;
}

/**
 * La fila con el token en claro, ESTÉ COMO ESTÉ: quien decide si una
 * credencial pausada se usa es la resolución, no esta lectura.
 */
export async function getAiCredentialSecret(
  organizationId: string
): Promise<AiCredentialSecret | null> {
  const row = await rowDe(organizationId);
  if (!row) return null;
  return {
    ...toPublic(row),
    token: decryptSecret({
      cipher: row.tokenCipher,
      iv: row.tokenIv,
      tag: row.tokenTag,
    }),
  };
}

const MENSAJES = {
  sin_token: "No hay una llave guardada: pega la llave del proveedor para configurar la IA",
  llave_requerida:
    "Cambiaste el proveedor o la dirección: pega la llave de ese destino. La guardada no se envía a otro sitio",
} as const;

export class AiCredentialError extends Error {
  constructor(readonly code: keyof typeof MENSAJES) {
    super(MENSAJES[code]);
    this.name = "AiCredentialError";
  }
}

/** 137 — ¿Guardar ese destino sin escribir la llave reutilizaría la de otro? */
export async function exigeLlaveNueva(organizationId: string, destino: DestinoIa): Promise<boolean> {
  const row = await rowDe(organizationId);
  return row !== null && !esElDestinoGuardado(row, destino);
}

/**
 * 137 — Orden único de los escritores de la credencial: primero este bloqueo
 * del negocio, después la fila y al final la auditoría (cuya clave foránea toca
 * `organization`). Sirve también cuando todavía no hay fila que tomar.
 */
export async function bloquearCredencialIa(tx: Ejecutor, organizationId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`ai-credential:${organizationId}`}, 0))`);
}

/** Siempre en transacción, con o sin constancia: los bloqueos duran hasta escribir. */
function escribirCredencial<T>(
  organizationId: string, que: Constancia | undefined, fn: (tx: Ejecutor) => Promise<T>,
): Promise<T> {
  return getDb().transaction(async (tx) => {
    await bloquearCredencialIa(tx, organizationId);
    const resultado = await fn(tx);
    if (que) await anotar(tx, que);
    return resultado;
  });
}

/**
 * Guarda (o reemplaza) la configuración de la organización.
 *
 * Con token: se cifra, se guarda y el estado VUELVE A `active`. Si el dueño
 * pegó una llave nueva es porque cree que la anterior estaba mal; dejarla
 * pausada sería que arregla el problema y su agente sigue mudo sin motivo
 * visible.
 *
 * Sin token: solo cambia el modelo sobre la fila que ya existe, con su llave y
 * su estado tal cual. Cambiar de modelo no arregla una llave rechazada, así
 * que no se finge que sí. Otro proveedor u otra dirección exigen la llave
 * (137): la guardada nunca sale hacia un destino distinto del suyo.
 */
export async function saveAiCredential(input: {
  organizationId: string;
  provider: AiProviderId;
  baseUrl: string;
  model: string;
  token?: string;
}, que?: Constancia, antes?: Precondicion): Promise<AiCredentialPublic> {
  const now = new Date();

  if (input.token === undefined) {
    const row = await escribirCredencial(input.organizationId, que, async (tx) => {
      await antes?.(tx);
      const [actual] = await tx
        .select()
        .from(schema.aiCredentials)
        .where(scoped(schema.aiCredentials.organizationId, input.organizationId))
        .limit(1)
        .for("update");
      // Sin fila no hay nada que actualizar: seguir alcanzaría a una creada después.
      if (!actual) throw new AiCredentialError("sin_token");
      if (!esElDestinoGuardado(actual, input)) throw new AiCredentialError("llave_requerida");
      const [escrita] = await tx
        .update(schema.aiCredentials)
        .set({
          provider: input.provider,
          // Lo pedido puede ser la versión saneada: la guardada se conserva.
          baseUrl: mismoDestinoIa(actual, input) ? input.baseUrl : actual.baseUrl,
          model: input.model,
          updatedAt: now,
        })
        .where(scoped(schema.aiCredentials.organizationId, input.organizationId))
        .returning();
      if (!escrita) throw new AiCredentialError("sin_token");
      return escrita;
    });
    return toPublic(row);
  }

  const enc = encryptSecret(input.token);
  const valores = {
    provider: input.provider,
    baseUrl: input.baseUrl,
    model: input.model,
    tokenCipher: enc.cipher,
    tokenIv: enc.iv,
    tokenTag: enc.tag,
    tokenLast4: last4(input.token),
    status: "active" as const,
    statusReason: null,
    statusChangedAt: now,
    updatedAt: now,
  };
  const rows = await escribirCredencial(input.organizationId, que, async (tx) => {
    await antes?.(tx);
    return tx
      .insert(schema.aiCredentials)
      .values({
        id: newId("aiCredentials"),
        organizationId: input.organizationId,
        ...valores,
      })
      .onConflictDoUpdate({
        target: [schema.aiCredentials.organizationId],
        set: valores,
      })
      .returning();
  });
  const row = rows[0];
  if (!row) throw new Error("no se pudo leer la credencial recién guardada");
  return toPublic(row);
}

export async function deleteAiCredential(organizationId: string,
  que?: Constancia
): Promise<void> {
  await escribirCredencial(organizationId, que, async (tx) => {
    await tx
      .delete(schema.aiCredentials)
      .where(scoped(schema.aiCredentials.organizationId, organizationId));
  });
}

/**
 * Qué hacer con el estado según lo que respondió el proveedor.
 *
 * Función PURA para poder probar la tabla de decisión sin base de datos: es
 * una de esas reglas que se ven obvias y se implementan mal.
 *
 * - **401** → la llave no sirve. Pausa.
 * - **402** → sin saldo. Pausa, con otro motivo: al dueño le sirve saber si
 *   tiene que cambiar la llave o recargar la cuenta.
 * - **429** → límite de TASA, no falta de crédito. **No pausa**: confundirlos
 *   apagaría el agente por una ráfaga de tráfico, justo cuando más se necesita.
 * - Cualquier otro error (500 del proveedor, timeout, red) → tampoco pausa.
 *   Un hipo del proveedor no es un problema de la credencial.
 */
export function estadoSegunRespuesta(httpStatus: number): AiStatus | null {
  if (httpStatus === 401) return "paused_invalid_token";
  if (httpStatus === 402) return "paused_no_credit";
  return null;
}

/** Aplica la pausa que dicte el proveedor. Devuelve true si pausó. */
export async function marcarEstadoPorRespuesta(
  organizationId: string,
  httpStatus: number,
  detalle?: string
): Promise<boolean> {
  const nuevo = estadoSegunRespuesta(httpStatus);
  if (!nuevo) return false;
  const db = getDb();
  await db
    .update(schema.aiCredentials)
    .set({
      status: nuevo,
      statusReason: detalle?.slice(0, 200) ?? null,
      statusChangedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(scoped(schema.aiCredentials.organizationId, organizationId));
  return true;
}

/**
 * El proveedor aceptó la llave guardada (botón «Probar conexión»): si estaba
 * pausada, vuelve a `active`. Es el camino de «recargué saldo y quiero que
 * vuelva a contestar» sin tener que pegar la misma llave otra vez.
 */
export async function marcarActiva(organizationId: string): Promise<void> {
  const db = getDb();
  await db
    .update(schema.aiCredentials)
    .set({
      status: "active",
      statusReason: null,
      statusChangedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(scoped(schema.aiCredentials.organizationId, organizationId));
}
