import { eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { registrarAuditoria } from "@/server/permisos/auditoria";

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
export async function autorizarPrecioBajoCosto(input: {
  organizationId: string; itemId: string; actorUserId: string;
  reason: string; priceMinor: number; costMinor: number;
}): Promise<ResultadoAutorizarPrecio> {
  const reason = input.reason.trim();
  if (!reason || reason.length > 200) return { ok: false, reason: "motivo_invalido" };
  return getDb().transaction(async (tx): Promise<ResultadoAutorizarPrecio> => {
    const [item] = await tx.select({
      id: schema.inventoryItem.id, priceMinor: schema.inventoryItem.priceMinor,
      costMinor: schema.inventoryItem.costMinor,
    }).from(schema.inventoryItem).where(scoped(
      schema.inventoryItem.organizationId, input.organizationId, eq(schema.inventoryItem.id, input.itemId),
    )).limit(1).for("update");
    if (!item) return { ok: false, reason: "not_found" };
    if (item.priceMinor !== input.priceMinor || item.costMinor === null || item.costMinor !== input.costMinor) {
      return { ok: false, reason: "condiciones_cambiaron" };
    }
    if (item.costMinor === null || item.priceMinor >= item.costMinor) return { ok: false, reason: "sin_perdida" };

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
