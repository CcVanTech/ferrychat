import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId, newOrderId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { claveDeCiclo, puedeTransicionar } from "@/lib/pedidos-transiciones";
import type { ArticuloPatch } from "@/server/orders/articulo-patch";
import { tieneHistorial } from "@/server/orders/articulo-historial";
import { descartarFotoDeArticulo } from "@/server/orders/imagen";
import { aparienciaInvalida } from "@/lib/inventario-apariencia";
import { claveSku } from "@/lib/inventario-csv";

export type OrderResult =
  | { ok: true; orderId: string; changed: boolean }
  | { ok: false; reason: "not_found" | "invalid_state" | "insufficient_stock" | "empty_order" };

const cents = (value: number) => Number.isSafeInteger(value) && value >= 0;
const taxFor = (base: number, rateBps: number | null) =>
  rateBps === null ? 0 : Math.round((base * rateBps) / 10_000);

class OrderAbort extends Error {
  constructor(readonly result: OrderResult) {
    super(result.ok ? "order_abort" : result.reason);
  }
}

/**
 * Cada item se descuenta por UPDATE condicional. PostgreSQL bloquea cada fila;
 * en concurrencia el segundo UPDATE reevalúa `stock >= qty` y no sobrevende.
 * Todas las filas y el pedido comparten transacción; cualquier stock faltante
 * revierte descuentos anteriores.
 */
export async function confirmOrder(input: {
  organizationId: string;
  orderId: string;
  actorUserId: string;
}): Promise<OrderResult> {
  try {
    return await getDb().transaction(async (tx) => {
    const orders = await tx.select().from(schema.customerOrder).where(scoped(
      schema.customerOrder.organizationId, input.organizationId,
      eq(schema.customerOrder.id, input.orderId)
    )).limit(1).for("update");
    const order = orders[0];
    if (!order) return { ok: false, reason: "not_found" };
    if (order.status !== "borrador") {
      if (order.status === "confirmado" || order.status === "preparando" || order.status === "entregado") {
        return { ok: true, orderId: order.id, changed: false };
      }
      return { ok: false, reason: "invalid_state" };
    }

    const lines = await tx.select().from(schema.customerOrderLine).where(scoped(
      schema.customerOrderLine.organizationId, input.organizationId,
      eq(schema.customerOrderLine.orderId, input.orderId)
    ));
    if (!lines.length) return { ok: false, reason: "empty_order" };
    const ordered = [...lines].sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId));
    // Ciclo: cuántas veces se confirmó antes (un reabierto vuelve a confirmarse).
    const [{ n: ciclo = 0 } = {}] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.orderStatusEvent).where(scoped(
      schema.orderStatusEvent.organizationId, input.organizationId,
      and(eq(schema.orderStatusEvent.orderId, order.id), eq(schema.orderStatusEvent.toStatus, "confirmado"))
    ));
    let subtotal = 0;
    let tax = 0;
    const snapshots: Array<{ id: string; itemId: string; qty: number; sku: string; name: string; unit: string; price: number; rate: number | null; lineSubtotal: number; lineTax: number }> = [];

    for (const line of ordered) {
      const changed = await tx.update(schema.inventoryItem)
        .set({ stock: sql`${schema.inventoryItem.stock} - ${line.quantity}`, updatedAt: new Date() })
        .where(scoped(
          schema.inventoryItem.organizationId, input.organizationId,
          and(eq(schema.inventoryItem.id, line.inventoryItemId), eq(schema.inventoryItem.active, true),
            sql`${schema.inventoryItem.stock} >= ${line.quantity}`)
        )).returning();
      const item = changed[0];
      if (!item) throw new OrderAbort({ ok: false, reason: "insufficient_stock" });
      const lineSubtotal = item.priceMinor * line.quantity;
      const lineTax = taxFor(lineSubtotal, item.taxRateBps);
      if (!cents(lineSubtotal) || !cents(lineTax)) throw new OrderAbort({ ok: false, reason: "invalid_state" });
      subtotal += lineSubtotal;
      tax += lineTax;
      snapshots.push({ id: line.id, itemId: item.id, qty: line.quantity, sku: item.sku, name: item.name, unit: item.unit, price: item.priceMinor, rate: item.taxRateBps, lineSubtotal, lineTax });
      await tx.insert(schema.inventoryMovement).values({
        id: newId("inventoryMovement"), organizationId: input.organizationId,
        inventoryItemId: item.id, orderId: order.id, kind: "confirmacion",
        quantityDelta: -line.quantity, stockAfter: item.stock, reason: `Pedido ${order.id}`,
        idempotencyKey: claveDeCiclo(`order:${order.id}:confirm:${item.id}`, ciclo), actorUserId: input.actorUserId,
      });
    }
    const total = subtotal + tax;
    if (![subtotal, tax, total].every(cents)) throw new OrderAbort({ ok: false, reason: "invalid_state" });
    for (const s of snapshots) {
      await tx.update(schema.customerOrderLine).set({
        sku: s.sku, name: s.name, unit: s.unit, unitPriceMinor: s.price,
        taxRateBps: s.rate, lineSubtotalMinor: s.lineSubtotal, lineTaxMinor: s.lineTax,
      }).where(scoped(schema.customerOrderLine.organizationId, input.organizationId, eq(schema.customerOrderLine.id, s.id)));
    }
    await tx.update(schema.customerOrder).set({
      status: "confirmado", subtotalMinor: subtotal, taxMinor: tax, totalMinor: total,
      confirmedAt: new Date(), updatedAt: new Date(),
    }).where(scoped(schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, order.id)));
    await tx.insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"), organizationId: input.organizationId,
      orderId: order.id, fromStatus: "borrador", toStatus: "confirmado",
      actorUserId: input.actorUserId,
    });
    return { ok: true, orderId: order.id, changed: true };
    });
  } catch (error) {
    if (error instanceof OrderAbort) return error.result;
    throw error;
  }
}

export async function createDraftOrder(input: {
  organizationId: string; contactId: string; conversationId?: string;
  currency: string; deliveryAddress?: string;
  lines: Array<{ inventoryItemId: string; quantity: number }>;
}): Promise<{ id: string } | null> {
  /**
   * 080 — El ID corto (`newOrderId`) tiene 8 caracteres de base32: una colisión
   * es improbable pero posible. Reintentamos la transacción completa (la
   * violación de unicidad de PostgreSQL la aborta, así que no vale reintentar
   * el INSERT dentro de ella) y, si se agotan los intentos, fallamos con un
   * error explícito en vez de devolver un pedido a medias.
   */
  const intentos = 5;
  for (let intento = 1; ; intento++) {
    try {
      return await crearBorradorDePedido(input);
    } catch (error) {
      if (!esColisionDeId(error)) throw error;
      if (intento >= intentos) {
        throw new Error(
          `No se pudo generar un identificador único para el pedido tras ${intentos} intentos`,
          { cause: error }
        );
      }
    }
  }
}

async function crearBorradorDePedido(input: {
  organizationId: string; contactId: string; conversationId?: string;
  currency: string; deliveryAddress?: string;
  lines: Array<{ inventoryItemId: string; quantity: number }>;
}): Promise<{ id: string } | null> {
  return getDb().transaction(async (tx) => {
    const contact = await tx.select({ id: schema.contact.id }).from(schema.contact).where(scoped(
      schema.contact.organizationId, input.organizationId, eq(schema.contact.id, input.contactId)
    )).limit(1);
    if (!contact[0]) return null;
    if (input.conversationId) {
      const conversation = await tx.select({ id: schema.conversation.id }).from(schema.conversation).where(scoped(
        schema.conversation.organizationId, input.organizationId,
        and(eq(schema.conversation.id, input.conversationId), eq(schema.conversation.contactId, input.contactId))
      )).limit(1);
      if (!conversation[0]) return null;
    }
    const ids = [...new Set(input.lines.map((line) => line.inventoryItemId))];
    if (ids.length !== input.lines.length || ids.length === 0) return null;
    const items = await tx.select().from(schema.inventoryItem).where(scoped(
      schema.inventoryItem.organizationId, input.organizationId,
      inArray(schema.inventoryItem.id, ids)
    ));
    if (items.length !== ids.length || items.some((item) => !item.active)) return null;
    const orderId = newOrderId();
    await tx.insert(schema.customerOrder).values({
      id: orderId, organizationId: input.organizationId, contactId: input.contactId,
      conversationId: input.conversationId ?? null, currency: input.currency,
      deliveryAddress: input.deliveryAddress ?? null,
    });
    const byId = new Map(items.map((item) => [item.id, item]));
    await tx.insert(schema.customerOrderLine).values(input.lines.map((line) => {
      const item = byId.get(line.inventoryItemId)!;
      return {
        id: newId("orderLine"), organizationId: input.organizationId, orderId,
        inventoryItemId: item.id, quantity: line.quantity,
        sku: item.sku, name: item.name, unit: item.unit, unitPriceMinor: item.priceMinor,
        taxRateBps: item.taxRateBps, lineSubtotalMinor: 0, lineTaxMinor: 0,
      };
    }));
    return { id: orderId };
  });
}

/** 23505 es la violación de unicidad de PostgreSQL, directa o envuelta. */
function esColisionDeId(error: unknown): boolean {
  const code =
    (error as { code?: string })?.code ??
    (error as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

export async function transitionOrder(input: {
  organizationId: string; orderId: string; to: "preparando" | "entregado"; actorUserId: string;
}): Promise<OrderResult> {
  return getDb().transaction(async (tx) => {
    const [order] = await tx.select().from(schema.customerOrder).where(scoped(
      schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, input.orderId)
    )).limit(1).for("update");
    if (!order) return { ok: false, reason: "not_found" };
    if (order.status === input.to) return { ok: true, orderId: order.id, changed: false };
    const expected = input.to === "preparando" ? "confirmado" : "preparando";
    if (order.status !== expected) return { ok: false, reason: "invalid_state" };
    await tx.update(schema.customerOrder).set({ status: input.to, updatedAt: new Date() })
      .where(scoped(schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, order.id)));
    await tx.insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"), organizationId: input.organizationId,
      orderId: order.id, fromStatus: order.status, toStatus: input.to, actorUserId: input.actorUserId,
    });
    return { ok: true, orderId: order.id, changed: true };
  });
}

export async function cancelOrder(input: {
  organizationId: string; orderId: string; actorUserId: string;
}): Promise<OrderResult> {
  return getDb().transaction(async (tx) => {
    const rows = await tx.select().from(schema.customerOrder).where(scoped(
      schema.customerOrder.organizationId, input.organizationId,
      eq(schema.customerOrder.id, input.orderId)
    )).limit(1).for("update");
    const order = rows[0];
    if (!order) return { ok: false, reason: "not_found" };
    if (order.status === "cancelado") return { ok: true, orderId: order.id, changed: false };
    if (order.status === "entregado") return { ok: false, reason: "invalid_state" };
    if (order.status === "borrador") {
      await tx.update(schema.customerOrder).set({ status: "cancelado", updatedAt: new Date() })
        .where(scoped(schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, order.id)));
      await tx.insert(schema.orderStatusEvent).values({
        id: newId("orderStatusEvent"), organizationId: input.organizationId,
        orderId: order.id, fromStatus: "borrador", toStatus: "cancelado", actorUserId: input.actorUserId,
      });
      return { ok: true, orderId: order.id, changed: true };
    }
    const lines = await tx.select().from(schema.customerOrderLine).where(scoped(
      schema.customerOrderLine.organizationId, input.organizationId,
      eq(schema.customerOrderLine.orderId, order.id)
    ));
    const [{ n: ciclo = 0 } = {}] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.orderStatusEvent).where(scoped(
      schema.orderStatusEvent.organizationId, input.organizationId,
      and(eq(schema.orderStatusEvent.orderId, order.id), eq(schema.orderStatusEvent.toStatus, "cancelado"))
    ));
    for (const line of lines.sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId))) {
      const [item] = await tx.update(schema.inventoryItem).set({
        stock: sql`${schema.inventoryItem.stock} + ${line.quantity}`, updatedAt: new Date(),
      }).where(scoped(schema.inventoryItem.organizationId, input.organizationId, eq(schema.inventoryItem.id, line.inventoryItemId)))
        .returning();
      if (!item) return { ok: false, reason: "invalid_state" };
      await tx.insert(schema.inventoryMovement).values({
        id: newId("inventoryMovement"), organizationId: input.organizationId,
        inventoryItemId: item.id, orderId: order.id, kind: "cancelacion",
        quantityDelta: line.quantity, stockAfter: item.stock, reason: `Cancelación ${order.id}`,
        idempotencyKey: claveDeCiclo(`order:${order.id}:cancel:${item.id}`, ciclo), actorUserId: input.actorUserId,
      });
    }
    await tx.update(schema.customerOrder).set({ status: "cancelado", updatedAt: new Date() })
      .where(scoped(schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, order.id)));
    await tx.insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"), organizationId: input.organizationId,
      orderId: order.id, fromStatus: order.status, toStatus: "cancelado", actorUserId: input.actorUserId,
    });
    return { ok: true, orderId: order.id, changed: true };
  });
}

/**
 * `cancelado → borrador`. Solo desde cancelado (un entregado o un pedido vivo
 * dan `invalid_state`). No toca inventario: cancelar ya repuso el stock y el
 * movimiento queda en el libro. Confirmar de nuevo descuenta otra vez.
 */
export async function reopenOrder(input: {
  organizationId: string; orderId: string; actorUserId: string;
}): Promise<OrderResult> {
  return getDb().transaction(async (tx) => {
    const [order] = await tx.select().from(schema.customerOrder).where(scoped(
      schema.customerOrder.organizationId, input.organizationId,
      eq(schema.customerOrder.id, input.orderId)
    )).limit(1).for("update");
    if (!order) return { ok: false, reason: "not_found" };
    if (!puedeTransicionar(order.status, "borrador")) return { ok: false, reason: "invalid_state" };
    await tx.update(schema.customerOrder).set({ status: "borrador", updatedAt: new Date() })
      .where(scoped(schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, order.id)));
    await tx.insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"), organizationId: input.organizationId,
      orderId: order.id, fromStatus: "cancelado", toStatus: "borrador", actorUserId: input.actorUserId,
    });
    return { ok: true, orderId: order.id, changed: true };
  });
}

export async function adjustInventory(input: {
  organizationId: string; itemId: string; delta: number; reason: string; actorUserId: string; idempotencyKey: string;
}): Promise<{ stock: number } | null> {
  return getDb().transaction(async (tx) => {
    const prior = await tx.select({ stock: schema.inventoryMovement.stockAfter })
      .from(schema.inventoryMovement).where(scoped(
        schema.inventoryMovement.organizationId, input.organizationId,
        eq(schema.inventoryMovement.idempotencyKey, `manual:${input.idempotencyKey}`)
      )).limit(1);
    if (prior[0]) return { stock: prior[0].stock };
    const [item] = await tx.update(schema.inventoryItem).set({
      stock: sql`${schema.inventoryItem.stock} + ${input.delta}`, updatedAt: new Date(),
    }).where(scoped(
      schema.inventoryItem.organizationId, input.organizationId,
      and(eq(schema.inventoryItem.id, input.itemId), sql`${schema.inventoryItem.stock} + ${input.delta} >= 0`)
    )).returning();
    if (!item) return null;
    await tx.insert(schema.inventoryMovement).values({
      id: newId("inventoryMovement"), organizationId: input.organizationId,
      inventoryItemId: item.id, kind: "ajuste", quantityDelta: input.delta,
      stockAfter: item.stock, reason: input.reason,
      idempotencyKey: `manual:${input.idempotencyKey}`, actorUserId: input.actorUserId,
    });
    return { stock: item.stock };
  });
}

export class SkuDuplicadoError extends Error {
  constructor() { super("sku_duplicado"); }
}

/**
 * Edita un artículo: nombre y SKU (F3c), precio, IVA, mínimo, categoría, apariencia y activo. Nunca toca `stock`: la existencia
 * solo cambia por ajustes o pedidos, para que cada cambio quede en el libro.
 * Devuelve `null` si el artículo no existe en esta organización.
 */
export async function updateInventoryItem(input: {
  organizationId: string; itemId: string; patch: ArticuloPatch;
}): Promise<typeof schema.inventoryItem.$inferSelect | null> {
  const { name, sku, priceMinor, taxRateBps, minimumStock, active, categoryId, icon, imageFit, imageBg } = input.patch;
  // Defensa final: la apariencia solo entra desde las listas cerradas (las rutas ya responden 422 tipado).
  if (aparienciaInvalida({ icon, imageFit, imageBg })) throw new Error("apariencia_invalida");
  const cambios = {
    ...(name !== undefined && { name }),
    ...(sku !== undefined && { sku }),
    ...(icon !== undefined && { icon }),
    ...(imageFit !== undefined && { imageFit }),
    ...(imageBg !== undefined && { imageBg }),
    ...(priceMinor !== undefined && { priceMinor }),
    ...(taxRateBps !== undefined && { taxRateBps }),
    ...(minimumStock !== undefined && { minimumStock }),
    ...(active !== undefined && { active }),
    ...(categoryId !== undefined && { categoryId }),
    updatedAt: new Date(),
  };
  const donde = scoped(
    schema.inventoryItem.organizationId, input.organizationId,
    eq(schema.inventoryItem.id, input.itemId)
  );
  if (sku === undefined) {
    const [item] = await getDb().update(schema.inventoryItem).set(cambios).where(donde).returning();
    return item ?? null;
  }
  try {
    return await getDb().transaction(async (tx) => {
      // La importación CSV compara el SKU sin mayúsculas ni espacios repetidos (`claveSku`): se
      // rechaza lo que ahí chocaría con otro artículo, no solo la igualdad exacta del índice.
      const [choque] = await tx.select({ id: schema.inventoryItem.id }).from(schema.inventoryItem).where(scoped(
        schema.inventoryItem.organizationId, input.organizationId,
        and(
          ne(schema.inventoryItem.id, input.itemId),
          sql`lower(regexp_replace(btrim(${schema.inventoryItem.sku}), '\\s+', ' ', 'g')) = ${claveSku(sku)}`
        )
      )).limit(1);
      if (choque) throw new SkuDuplicadoError();
      const [item] = await tx.update(schema.inventoryItem).set(cambios).where(donde).returning();
      return item ?? null;
    });
  } catch (error) {
    const code = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    // El índice único es la defensa final ante una carrera.
    if (code === "23505") throw new SkuDuplicadoError();
    throw error;
  }
}

export type BorrarArticuloResultado =
  | { status: "deleted" }
  | { status: "not_found" }
  | { status: "tiene_historial" };

/**
 * Borra un artículo sin historial. Con movimientos o líneas de pedido no borra
 * nada: devuelve `tiene_historial` y quien llama ofrece desactivarlo. El
 * artículo se bloquea mientras se decide, para que un pedido que lo tome a la
 * vez no deje una FK colgando; si aun así la base lo rechaza (23503), también
 * es `tiene_historial`.
 */
export async function deleteInventoryItem(input: {
  organizationId: string; itemId: string;
}): Promise<BorrarArticuloResultado> {
  try {
    let fotoABorrar = null as string | null;
    const resultado = await getDb().transaction(async (tx): Promise<BorrarArticuloResultado> => {
      const [item] = await tx.select({ id: schema.inventoryItem.id, imageAssetId: schema.inventoryItem.imageAssetId }).from(schema.inventoryItem).where(scoped(
        schema.inventoryItem.organizationId, input.organizationId,
        eq(schema.inventoryItem.id, input.itemId)
      )).limit(1).for("update");
      if (!item) return { status: "not_found" };

      const [movimiento] = await tx.select({ id: schema.inventoryMovement.id }).from(schema.inventoryMovement).where(scoped(
        schema.inventoryMovement.organizationId, input.organizationId,
        eq(schema.inventoryMovement.inventoryItemId, item.id)
      )).limit(1);
      const [linea] = await tx.select({ id: schema.customerOrderLine.id }).from(schema.customerOrderLine).where(scoped(
        schema.customerOrderLine.organizationId, input.organizationId,
        eq(schema.customerOrderLine.inventoryItemId, item.id)
      )).limit(1);
      if (tieneHistorial({ movimientos: Boolean(movimiento), lineas: Boolean(linea) })) {
        return { status: "tiene_historial" };
      }

      await tx.delete(schema.inventoryItem).where(scoped(
        schema.inventoryItem.organizationId, input.organizationId,
        eq(schema.inventoryItem.id, item.id)
      ));
      fotoABorrar = item.imageAssetId;
      return { status: "deleted" };
    });
    // 081: con el artículo ya borrado, su foto (fila y archivo) no la usa nadie.
    if (resultado.status === "deleted" && fotoABorrar) await descartarFotoDeArticulo(input.organizationId, fotoABorrar);
    return resultado;
  } catch (error) {
    const code = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23503") return { status: "tiene_historial" };
    throw error;
  }
}

export async function createInventoryItem(input: {
  organizationId: string; sku: string; name: string; unit: string;
  priceMinor: number; taxRateBps: number | null; stock: number; minimumStock: number;
  categoryId?: string | null;
  /** 081 (F3b) — apariencia opcional; sin ella valen los predeterminados de la base. */
  icon?: string | null;
  imageFit?: string;
  imageBg?: string;
}): Promise<{ id: string } | null> {
  if (aparienciaInvalida(input)) throw new Error("apariencia_invalida");
  const id = newId("inventoryItem");
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const [item] = await tx.insert(schema.inventoryItem).values({
      id, ...input,
    }).onConflictDoNothing({
      target: [schema.inventoryItem.organizationId, schema.inventoryItem.sku],
    }).returning({ id: schema.inventoryItem.id, stock: schema.inventoryItem.stock });
    if (!item) return null;
    if (item.stock > 0) {
      await tx.insert(schema.inventoryMovement).values({
        id: newId("inventoryMovement"), organizationId: input.organizationId,
        inventoryItemId: id, kind: "ajuste", quantityDelta: item.stock,
        stockAfter: item.stock, reason: "Existencia inicial",
        idempotencyKey: `initial:${id}`, actorUserId: null,
      });
    }
    return { id: item.id };
  });
  return result;
}
