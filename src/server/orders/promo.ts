import { createHash } from "node:crypto";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  MENSAJE_RECHAZO_PROMO, codigoPromoValido, cotizarPromo, normalizarCodigo,
  type CotizacionPromo, type CotizacionPromoOk, type FamiliaParaPromo, type LineaParaPromo,
  type LineaCotizadaPromo, type MotivoRechazoPromo, type PromoLineaDto, type PromoPreviewDto,
  type PromoRedemptionDto,
} from "@/lib/promos";
import { promoParaCotizarPorCodigo } from "@/server/promos";
import { bloquearFamilias } from "@/server/orders/familias";
import type { VigenciaArticulo } from "@/lib/fiscal-pedido";

type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Lector = ReturnType<typeof getDb> | Transaccion;

const { customerOrder, customerOrderLine, inventoryItem, inventoryFamily, promoRedemption } = schema;

export function tokenDeHuella(huella: string): string {
  return createHash("sha256").update(huella).digest("base64url");
}

export function tokenDeCotizacion(cotizacion: CotizacionPromoOk): string {
  return tokenDeHuella(cotizacion.huella);
}

export async function familiasDeLaOrganizacion(
  db: Lector, organizationId: string,
): Promise<FamiliaParaPromo[]> {
  return db.select({ id: inventoryFamily.id, parentId: inventoryFamily.parentId })
    .from(inventoryFamily)
    .where(scoped(inventoryFamily.organizationId, organizationId));
}

/**
 * Líneas de un pedido para cotizar: usa el precio, IVA y familia ACTUALES del
 * artículo (lo mismo que leerá la confirmación), con el snapshot de la línea
 * como respaldo si el artículo ya no existe. El cálculo no reserva stock.
 */
export async function lineasDePedidoParaPromo(
  db: Lector, organizationId: string, orderId: string,
): Promise<Array<LineaParaPromo & { periodosFiscales: VigenciaArticulo[] | null }>> {
  const lineas = await db.select({
    id: customerOrderLine.id,
    inventoryItemId: customerOrderLine.inventoryItemId,
    quantity: customerOrderLine.quantity,
    snapshotPrice: customerOrderLine.unitPriceMinor,
    snapshotTax: customerOrderLine.taxRateBps,
  }).from(customerOrderLine)
    .where(scoped(customerOrderLine.organizationId, organizationId, eq(customerOrderLine.orderId, orderId)));
  if (lineas.length === 0) return [];
  const ids = [...new Set(lineas.map((l) => l.inventoryItemId))];
  const items = await db.select({
    id: inventoryItem.id, priceMinor: inventoryItem.priceMinor,
    taxRateBps: inventoryItem.taxRateBps, familyId: inventoryItem.familyId,
    periodosFiscales: inventoryItem.periodosFiscales,
  }).from(inventoryItem).where(scoped(
    inventoryItem.organizationId, organizationId, inArray(inventoryItem.id, ids),
  ));
  const porId = new Map(items.map((i) => [i.id, i]));
  return lineas.map((l) => {
    const item = porId.get(l.inventoryItemId);
    return {
      lineId: l.id,
      inventoryItemId: l.inventoryItemId,
      quantity: l.quantity,
      unitPriceMinor: item ? item.priceMinor : l.snapshotPrice,
      taxRateBps: item ? item.taxRateBps : l.snapshotTax,
      familyId: item ? item.familyId : null,
      periodosFiscales: item?.periodosFiscales ?? null,
    };
  });
}

export function lineaCotizadaADto(linea: LineaCotizadaPromo): PromoLineaDto {
  return {
    lineId: linea.lineId,
    inventoryItemId: linea.inventoryItemId,
    quantity: linea.quantity,
    unitPriceMinor: linea.unitPriceMinor,
    taxRateBps: linea.taxRateBps,
    eligible: linea.eligible,
    baseMinor: linea.baseMinor,
    discountMinor: linea.discountMinor,
    netBaseMinor: linea.netBaseMinor,
    taxMinor: linea.taxMinor,
  };
}

export function previewDtoDeCotizacion(cotizacion: CotizacionPromo, code: string): PromoPreviewDto {
  if (!cotizacion.ok) {
    return { status: "invalida", code, motivo: cotizacion.motivo, mensaje: cotizacion.mensaje };
  }
  return {
    status: "valida",
    code: cotizacion.code,
    kind: cotizacion.kind,
    percentBps: cotizacion.percentBps,
    fixedValueMinor: cotizacion.fixedValueMinor,
    currency: cotizacion.currency,
    lines: cotizacion.lines.map(lineaCotizadaADto),
    subtotalMinor: cotizacion.subtotalMinor,
    discountMinor: cotizacion.discountMinor,
    taxMinor: cotizacion.taxMinor,
    totalMinor: cotizacion.totalMinor,
    previewToken: tokenDeCotizacion(cotizacion),
  };
}

export function previewInvalida(code: string, motivo: MotivoRechazoPromo): PromoPreviewDto {
  return { status: "invalida", code, motivo, mensaje: MENSAJE_RECHAZO_PROMO[motivo] };
}

/** Vista previa de un borrador con código aplicado, leída en su transacción coherente. */
export async function previewDeBorrador(
  db: Lector,
  organizationId: string,
  order: Pick<typeof customerOrder.$inferSelect, "id" | "promoCode" | "currency">,
  ahora: Date,
): Promise<PromoPreviewDto | null> {
  if (!order.promoCode) return null;
  const code = normalizarCodigo(order.promoCode);
  const promo = await promoParaCotizarPorCodigo(db, organizationId, code);
  if (!promo) return previewInvalida(code, "no_existe");
  const [lineas, familias] = await Promise.all([
    lineasDePedidoParaPromo(db, organizationId, order.id),
    familiasDeLaOrganizacion(db, organizationId),
  ]);
  const cotizacion = cotizarPromo({ promo, lineas, currency: order.currency, ahora, familias });
  return previewDtoDeCotizacion(cotizacion, code);
}

export type ResultadoAplicarPromo =
  | { ok: true; code: string }
  | { ok: false; reason: "not_found" | "pedido_no_borrador" }
  | { ok: false; reason: "promo_invalida"; motivo: MotivoRechazoPromo; message: string };

/**
 * Aplica o quita (con `code: null`) un código en un borrador. La aplicación es
 * solo una propuesta: no consume cupo; valida contra el árbol y el cupo de
 * ese instante y guarda el código normalizado. Si el código no aplica no
 * modifica nada. Quitar siempre está permitido en borrador.
 */
export async function aplicarCodigoEnBorrador(input: {
  organizationId: string; orderId: string; code: string | null; ahora?: Date;
}): Promise<ResultadoAplicarPromo> {
  const { organizationId, orderId } = input;
  return getDb().transaction(async (tx): Promise<ResultadoAplicarPromo> => {
    const [order] = await tx.select().from(customerOrder).where(scoped(
      customerOrder.organizationId, organizationId, eq(customerOrder.id, orderId),
    )).limit(1).for("update");
    if (!order) return { ok: false, reason: "not_found" };
    if (order.status !== "borrador") return { ok: false, reason: "pedido_no_borrador" };
    if (input.code === null) {
      await tx.update(customerOrder).set({ promoCode: null, updatedAt: new Date() })
        .where(scoped(customerOrder.organizationId, organizationId, eq(customerOrder.id, orderId)));
      return { ok: true, code: "" };
    }
    const code = normalizarCodigo(input.code);
    if (!codigoPromoValido(code)) return { ok: false, reason: "promo_invalida", motivo: "no_existe", message: MENSAJE_RECHAZO_PROMO.no_existe };
    // El árbol de familias se lee bajo el mismo bloqueo que sus mutaciones: vista coherente.
    await bloquearFamilias(tx, organizationId);
    const promo = await promoParaCotizarPorCodigo(tx, organizationId, code);
    if (!promo) return { ok: false, reason: "promo_invalida", motivo: "no_existe", message: MENSAJE_RECHAZO_PROMO.no_existe };
    const [lineas, familias] = await Promise.all([
      lineasDePedidoParaPromo(tx, organizationId, order.id),
      familiasDeLaOrganizacion(tx, organizationId),
    ]);
    const ahora = input.ahora ?? new Date();
    const cotizacion = cotizarPromo({ promo, lineas, currency: order.currency, ahora, familias });
    if (!cotizacion.ok) return { ok: false, reason: "promo_invalida", motivo: cotizacion.motivo, message: cotizacion.mensaje };
    await tx.update(customerOrder).set({ promoCode: promo.code, updatedAt: new Date() })
      .where(scoped(customerOrder.organizationId, organizationId, eq(customerOrder.id, orderId)));
    return { ok: true, code: promo.code };
  });
}

function lineasDeBreakdown(valor: unknown): PromoLineaDto[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((l): l is PromoLineaDto =>
    Boolean(l) && typeof l === "object" && typeof (l as PromoLineaDto).inventoryItemId === "string");
}

export async function redencionesDePedido(
  db: Lector, organizationId: string, orderId: string,
): Promise<PromoRedemptionDto[]> {
  const filas = await db.select().from(promoRedemption).where(scoped(
    promoRedemption.organizationId, organizationId, eq(promoRedemption.orderId, orderId),
  )).orderBy(desc(promoRedemption.createdAt), desc(promoRedemption.cycle), desc(promoRedemption.id));
  return filas.map((fila) => ({
    id: fila.id,
    promoId: fila.promoId,
    code: fila.code,
    kind: fila.kind,
    percentBps: fila.percentBps,
    fixedValueMinor: fila.fixedValueMinor,
    currency: fila.currency,
    cycle: fila.cycle,
    subtotalMinor: fila.subtotalMinor,
    discountMinor: fila.discountMinor,
    taxMinor: fila.taxMinor,
    totalMinor: fila.totalMinor,
    lines: lineasDeBreakdown(fila.breakdown),
    status: fila.status,
    createdAt: fila.createdAt.toISOString(),
    releasedAt: fila.releasedAt?.toISOString() ?? null,
    releaseReason: fila.releaseReason === "cancelado" || fila.releaseReason === "borrador" ? fila.releaseReason : null,
  }));
}

/**
 * Guarda el canje activo de una confirmación con su desglose histórico
 * inmutable. Debe llamarse dentro de la transacción de confirmación, con el
 * pedido, el árbol de familias y la fila de la promo ya bloqueados.
 */
export async function registrarCanje(input: {
  tx: Transaccion;
  organizationId: string;
  orderId: string;
  actorUserId: string;
  cycle: number;
  promoId: string;
  cotizacion: CotizacionPromoOk;
}) {
  const { tx, organizationId, orderId, actorUserId, cycle, promoId, cotizacion } = input;
  const [fila] = await tx.insert(promoRedemption).values({
    id: newId("promoRedemption"),
    organizationId,
    promoId,
    orderId,
    cycle,
    code: cotizacion.code,
    kind: cotizacion.kind,
    percentBps: cotizacion.percentBps,
    fixedValueMinor: cotizacion.fixedValueMinor,
    currency: cotizacion.currency,
    subtotalMinor: cotizacion.subtotalMinor,
    discountMinor: cotizacion.discountMinor,
    taxMinor: cotizacion.taxMinor,
    totalMinor: cotizacion.totalMinor,
    breakdown: cotizacion.lines.map(lineaCotizadaADto),
    status: "activo",
    createdByUserId: actorUserId,
    createdAt: sql`clock_timestamp()`,
  }).returning({ id: promoRedemption.id });
  if (!fila) throw new Error("No se registró el canje del código");
  return fila.id;
}

/**
 * Libera el canje activo de un pedido al cancelarlo o volverlo a borrador.
 * Debe llamarse con el pedido ya bloqueado, dentro de la transacción de la
 * transición admitida. Bloquea la fila de la promo para serializar el cupo
 * frente a confirmaciones concurrentes. Devuelve `true` solo si liberó uno.
 */
export async function liberarCanjeActivo(input: {
  tx: Transaccion;
  organizationId: string;
  orderId: string;
  actorUserId: string;
  motivo: "cancelado" | "borrador";
}): Promise<boolean> {
  const { tx, organizationId, orderId, actorUserId, motivo } = input;
  const [activo] = await tx.select().from(promoRedemption).where(scoped(
    promoRedemption.organizationId, organizationId,
    eq(promoRedemption.orderId, orderId), eq(promoRedemption.status, "activo"),
  )).limit(1).for("update");
  if (!activo) return false;
  await tx.select({ id: schema.promoCode.id }).from(schema.promoCode).where(scoped(
    schema.promoCode.organizationId, organizationId, eq(schema.promoCode.id, activo.promoId),
  )).limit(1).for("update");
  const [liberado] = await tx.update(promoRedemption).set({
    status: "liberado",
    releasedAt: sql`clock_timestamp()`,
    releasedByUserId: actorUserId,
    releaseReason: motivo,
  }).where(scoped(
    promoRedemption.organizationId, organizationId,
    eq(promoRedemption.id, activo.id), eq(promoRedemption.status, "activo"),
  )).returning({ id: promoRedemption.id });
  return Boolean(liberado);
}

/** ¿El pedido ya tuvo canjes activos (no liberados)? Devuelve cuántos (0/1 por índice único). */
export async function tieneCanjeActivo(db: Lector, organizationId: string, orderId: string): Promise<boolean> {
  const [fila] = await db.select({ id: promoRedemption.id }).from(promoRedemption).where(scoped(
    promoRedemption.organizationId, organizationId,
    eq(promoRedemption.orderId, orderId), eq(promoRedemption.status, "activo"),
  )).limit(1);
  return Boolean(fila);
}

