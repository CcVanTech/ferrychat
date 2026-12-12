import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { urlDeImagenDeArticulo } from "@/lib/inventario-imagen";
import { normalizeOrderId } from "@/lib/pedidos";

/**
 * DTO de detalle de un pedido (GET y PATCH comparten forma). El ID se busca
 * exacto y, si no aparece, sin distinguir mayúsculas contra la forma normalizada.
 */
export async function detalleDePedido(organizationId: string, id: string) {
  const buscar = (condicion: SQL) =>
    getDb().select({
      order: schema.customerOrder, contactName: schema.contact.name,
    }).from(schema.customerOrder).innerJoin(schema.contact, and(
      eq(schema.customerOrder.contactId, schema.contact.id),
      eq(schema.customerOrder.organizationId, schema.contact.organizationId)
    )).where(scoped(schema.customerOrder.organizationId, organizationId, condicion)).limit(1);
  let [record] = await buscar(eq(schema.customerOrder.id, id));
  if (!record) {
    [record] = await buscar(sql`lower(${schema.customerOrder.id}) = ${normalizeOrderId(id)}`);
  }
  if (!record) return null;
  const orderId = record.order.id;
  const [lines, history, changes] = await Promise.all([
    getDb().select().from(schema.customerOrderLine).where(scoped(
      schema.customerOrderLine.organizationId, organizationId,
      eq(schema.customerOrderLine.orderId, orderId)
    )),
    getDb().select().from(schema.orderStatusEvent).where(scoped(
      schema.orderStatusEvent.organizationId, organizationId,
      eq(schema.orderStatusEvent.orderId, orderId)
    )).orderBy(asc(schema.orderStatusEvent.occurredAt)),
    getDb().select({
      id: schema.orderChangeEvent.id, kind: schema.orderChangeEvent.kind,
      actorUserId: schema.orderChangeEvent.actorUserId, occurredAt: schema.orderChangeEvent.occurredAt,
    }).from(schema.orderChangeEvent).where(scoped(
      schema.orderChangeEvent.organizationId, organizationId,
      eq(schema.orderChangeEvent.orderId, orderId)
    )).orderBy(asc(schema.orderChangeEvent.occurredAt)),
  ]);
  const conImagen = await conApariencia(organizationId, lines);
  return { order: { ...record.order, contactName: record.contactName }, lines: conImagen, history, changes };
}

/**
 * Aditivo: cada renglón lleva la apariencia vigente de su artículo (foto,
 * ícono, ajuste y fondo) para la miniatura. Un artículo ya borrado queda en null.
 */
export async function conApariencia<T extends { inventoryItemId: string }>(organizationId: string, lines: T[]) {
  const ids = [...new Set(lines.map((l) => l.inventoryItemId))];
  const items = ids.length === 0 ? [] : await getDb().select({
    id: schema.inventoryItem.id, imageAssetId: schema.inventoryItem.imageAssetId,
    icon: schema.inventoryItem.icon, imageFit: schema.inventoryItem.imageFit, imageBg: schema.inventoryItem.imageBg,
  }).from(schema.inventoryItem).where(scoped(
    schema.inventoryItem.organizationId, organizationId, inArray(schema.inventoryItem.id, ids)
  ));
  const porId = new Map(items.map((i) => [i.id, i]));
  return lines.map((l) => {
    const i = porId.get(l.inventoryItemId);
    return {
      ...l,
      imageUrl: i ? urlDeImagenDeArticulo(i.imageAssetId) : null,
      icon: i?.icon ?? null, imageFit: i?.imageFit ?? null, imageBg: i?.imageBg ?? null,
    };
  });
}

export type LineaResumen = {
  inventoryItemId: string; name: string; quantity: number;
  imageUrl: string | null; icon: string | null; imageFit: string | null; imageBg: string | null;
};

/** Primeras 3 líneas de cada pedido (para la miniatura «+N») y cuántas hay en total. */
export async function resumenDeLineas(organizationId: string, orderIds: string[]) {
  const resumen = new Map<string, { lines: LineaResumen[]; lineCount: number }>();
  if (!orderIds.length) return resumen;
  const filas = await getDb().select({
    orderId: schema.customerOrderLine.orderId,
    inventoryItemId: schema.customerOrderLine.inventoryItemId,
    name: schema.customerOrderLine.name, quantity: schema.customerOrderLine.quantity,
    imageAssetId: schema.inventoryItem.imageAssetId, icon: schema.inventoryItem.icon,
    imageFit: schema.inventoryItem.imageFit, imageBg: schema.inventoryItem.imageBg,
  }).from(schema.customerOrderLine).innerJoin(schema.inventoryItem, and(
    eq(schema.customerOrderLine.inventoryItemId, schema.inventoryItem.id),
    eq(schema.customerOrderLine.organizationId, schema.inventoryItem.organizationId)
  )).where(scoped(
    schema.customerOrderLine.organizationId, organizationId,
    inArray(schema.customerOrderLine.orderId, orderIds)
  )).orderBy(asc(schema.customerOrderLine.id));
  for (const f of filas) {
    const entrada = resumen.get(f.orderId) ?? { lines: [], lineCount: 0 };
    entrada.lineCount += 1;
    if (entrada.lines.length < 3) {
      entrada.lines.push({
        inventoryItemId: f.inventoryItemId, name: f.name, quantity: f.quantity,
        imageUrl: urlDeImagenDeArticulo(f.imageAssetId), icon: f.icon ?? null,
        imageFit: f.imageFit ?? null, imageBg: f.imageBg ?? null,
      });
    }
    resumen.set(f.orderId, entrada);
  }
  return resumen;
}
