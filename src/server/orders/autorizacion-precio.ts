import { eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { registrarAuditoria } from "@/server/permisos/auditoria";
import { tokenDeHuella } from "@/server/orders/promo";
import { motivoAutorizacionValido, normalizarMotivoAutorizacion } from "@/lib/motivo-autorizacion";

type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Lector = ReturnType<typeof getDb> | Transaccion;

export type ResultadoAutorizarPrecio =
  | { ok: true; id: string; createdAt: string; already: boolean }
  | { ok: false; reason: "not_found" | "condiciones_cambiaron" | "sin_perdida" | "motivo_invalido" };

const auth = schema.priceCostAuthorization;

/**
 * 117 — Autoriza una venta a precio normal bajo costo para las condiciones
 * vigentes del artículo. Bloquea la fila del artículo y valida contra la
 * cotización observada; el reintento con las mismas condiciones es idempotente.
 * No devuelve ni registra costos en la respuesta ni en la auditoría.
 */
/** Referencia opaca de servidor: ata la autorización a organización, artículo y precio/costo vigentes. */
export function referenciaAutorizacionPrecio(input: {
  organizationId: string; itemId: string; priceMinor: number; costMinor: number;
}): string {
  return tokenDeHuella(JSON.stringify(["precio_autorizacion", 1, input.organizationId, input.itemId, input.priceMinor, input.costMinor]));
}

export function referenciaAutorizacionValida(esperada: string, recibida: string): boolean {
  if (esperada.length !== recibida.length) return false;
  let diff = 0;
  for (let i = 0; i < esperada.length; i++) diff |= esperada.charCodeAt(i) ^ recibida.charCodeAt(i);
  return diff === 0;
}

export type EstadoAutorizacionPrecio = {
  requerida: boolean;
  vigente: boolean;
  referencia: string | null;
  motivo?: string | null;
  autorizadaEn?: string | null;
};

/**
 * Estado de autorización de precio por artículo para la pantalla de Inventario.
 * `referencia` solo se emite cuando el artículo se vende bajo costo y es la
 * prueba opaca ligada a las condiciones actuales; no contiene importes.
 */
export async function estadosAutorizacionPrecio(
  db: Lector, organizationId: string,
  items: ReadonlyArray<{ id: string; priceMinor: number; costMinor: number | null }>,
): Promise<Map<string, EstadoAutorizacionPrecio>> {
  const mapa = new Map<string, EstadoAutorizacionPrecio>();
  const conPerdida: Array<{ id: string; referencia: string }> = [];
  for (const it of items) {
    const requerida = it.costMinor !== null && it.priceMinor < it.costMinor;
    if (!requerida) {
      mapa.set(it.id, { requerida: false, vigente: false, referencia: null });
      continue;
    }
    const referencia = referenciaAutorizacionPrecio({
      organizationId, itemId: it.id, priceMinor: it.priceMinor, costMinor: it.costMinor as number,
    });
    conPerdida.push({ id: it.id, referencia });
    mapa.set(it.id, { requerida: true, vigente: false, referencia });
  }
  if (conPerdida.length === 0) return mapa;
  const activas = await db.select({
    inventoryItemId: auth.inventoryItemId, priceMinor: auth.priceMinor, costMinor: auth.costMinor,
    reason: auth.reason, createdAt: auth.createdAt,
  }).from(auth).where(scoped(
    auth.organizationId, organizationId,
    inArray(auth.inventoryItemId, conPerdida.map((c) => c.id)), isNull(auth.revokedAt),
  ));
  const porItem = new Map(activas.map((a) => [a.inventoryItemId, a]));
  for (const it of items) {
    const estado = mapa.get(it.id);
    const fila = porItem.get(it.id);
    if (!estado?.requerida || !fila) continue;
    if (fila.priceMinor === it.priceMinor && fila.costMinor === it.costMinor) {
      mapa.set(it.id, {
        ...estado, vigente: true, motivo: fila.reason,
        autorizadaEn: fila.createdAt.toISOString(),
      });
    }
  }
  return mapa;
}

export async function autorizarPrecioBajoCosto(input: {
  organizationId: string; itemId: string; actorUserId: string;
  reason: string; reference: string;
}): Promise<ResultadoAutorizarPrecio> {
  const reason = normalizarMotivoAutorizacion(input.reason);
  if (!motivoAutorizacionValido(reason)) return { ok: false, reason: "motivo_invalido" };
  return getDb().transaction(async (tx): Promise<ResultadoAutorizarPrecio> => {
    const [item] = await tx.select({
      id: schema.inventoryItem.id, priceMinor: schema.inventoryItem.priceMinor,
      costMinor: schema.inventoryItem.costMinor,
    }).from(schema.inventoryItem).where(scoped(
      schema.inventoryItem.organizationId, input.organizationId, eq(schema.inventoryItem.id, input.itemId),
    )).limit(1).for("update");
    if (!item) return { ok: false, reason: "not_found" };
    if (item.costMinor === null) return { ok: false, reason: "sin_perdida" };
    const esperada = referenciaAutorizacionPrecio({
      organizationId: input.organizationId, itemId: item.id,
      priceMinor: item.priceMinor, costMinor: item.costMinor,
    });
    if (!referenciaAutorizacionValida(esperada, input.reference)) {
      return { ok: false, reason: "condiciones_cambiaron" };
    }
    if (item.priceMinor >= item.costMinor) return { ok: false, reason: "sin_perdida" };

    const [vigente] = await tx.select().from(auth).where(scoped(
      auth.organizationId, input.organizationId, eq(auth.inventoryItemId, item.id), isNull(auth.revokedAt),
    )).limit(1).for("update");
    if (vigente) {
      if (vigente.priceMinor === item.priceMinor && vigente.costMinor === item.costMinor) {
        return { ok: true, id: vigente.id, createdAt: vigente.createdAt.toISOString(), already: true };
      }
      await revocarFilas(tx, input.organizationId, item.id, input.actorUserId, "condiciones");
    }
    const [creada] = await tx.insert(auth).values({
      id: newId("priceCostAuthorization"), organizationId: input.organizationId,
      inventoryItemId: item.id, priceMinor: item.priceMinor, costMinor: item.costMinor,
      reason, actorUserId: input.actorUserId, createdAt: sql`clock_timestamp()`,
    }).returning({ id: auth.id, createdAt: auth.createdAt });
    if (!creada) throw new Error("No se creó la autorización de precio");
    await registrarAuditoria(tx, {
      organizationId: input.organizationId,
      actor: { tipo: "sesion", id: input.actorUserId },
      accion: "precio.autorizacion_bajo_costo",
      resultado: "permitido", objetivoTipo: "articulo", objetivoId: item.id,
    });
    return { ok: true, id: creada.id, createdAt: creada.createdAt.toISOString(), already: false };
  });
}

async function revocarFilas(
  tx: Transaccion, organizationId: string, itemId: string,
  actorUserId: string | null | undefined, motivo: "precio" | "costo" | "precio_costo" | "condiciones",
): Promise<number> {
  const filas = await tx.update(auth).set({
    revokedAt: sql`clock_timestamp()`, revokedReason: motivo, revokedByUserId: actorUserId ?? null,
  }).where(scoped(auth.organizationId, organizationId, eq(auth.inventoryItemId, itemId), isNull(auth.revokedAt)))
    .returning({ id: auth.id });
  if (filas.length > 0) {
    await registrarAuditoria(tx, {
      organizationId, actor: { tipo: "sesion", id: actorUserId ?? null },
      accion: "precio.autorizacion_revocada", resultado: "permitido",
      objetivoTipo: "articulo", objetivoId: itemId,
    });
  }
  return filas.length;
}

/** Revoca solo si precio o costo cambiaron de verdad; revertir después no reactiva nada. */
export async function revocarAutorizacionPrecioPorCambio(tx: Transaccion, input: {
  organizationId: string; itemId: string; actorUserId?: string | null;
  priceMinorAnterior: number; costMinorAnterior: number | null;
  priceMinorNuevo: number; costMinorNuevo: number | null;
}): Promise<number> {
  const cambioPrecio = input.priceMinorAnterior !== input.priceMinorNuevo;
  const cambioCosto = input.costMinorAnterior !== input.costMinorNuevo;
  if (!cambioPrecio && !cambioCosto) return 0;
  const motivo = cambioPrecio && cambioCosto ? "precio_costo" : cambioPrecio ? "precio" : "costo";
  return revocarFilas(tx, input.organizationId, input.itemId, input.actorUserId, motivo);
}

/** ¿Hay autorización vigente para las condiciones actuales del artículo? */
export async function tieneAutorizacionPrecioVigente(
  db: Lector, organizationId: string, itemId: string, priceMinor: number, costMinor: number,
): Promise<boolean> {
  const [fila] = await db.select({ id: auth.id }).from(auth).where(scoped(
    auth.organizationId, organizationId, eq(auth.inventoryItemId, itemId),
    eq(auth.priceMinor, priceMinor), eq(auth.costMinor, costMinor), isNull(auth.revokedAt),
  )).limit(1);
  return Boolean(fila);
}
