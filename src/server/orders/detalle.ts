import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { urlDeImagenDeArticulo } from "@/lib/inventario-imagen";
import { normalizeOrderId } from "@/lib/pedidos";
import { resumenDeCobro } from "@/lib/cobro";
import { abonosDePedido } from "@/server/orders/pagos";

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
  if (!record && id !== id.toLowerCase()) {
    [record] = await buscar(sql`lower(${schema.customerOrder.id}) = ${normalizeOrderId(id)}`);
  }
  if (!record) return null;
  const orderId = record.order.id;
  const [lines, history, changes, abonos] = await Promise.all([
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
    abonosDePedido(organizationId, orderId),
  ]);
  const conImagen = await conApariencia(organizationId, lines);
  const cobro = resumenDeCobro(record.order.totalMinor, abonos);
  return { order: { ...record.order, contactName: record.contactName }, lines: conImagen, history, changes, payments: abonos, cobro };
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
  const filas = await getDb().execute(sql`
    SELECT l.order_id AS "orderId", l.inventory_item_id AS "inventoryItemId",
      l.name, l.quantity, i.image_asset_id AS "imageAssetId", i.icon,
      i.image_fit AS "imageFit", i.image_bg AS "imageBg",
      ranked.line_count AS "lineCount"
    FROM (
      SELECT order_id, id, count(*) OVER (PARTITION BY order_id)::int AS line_count,
        row_number() OVER (PARTITION BY order_id ORDER BY id ASC) AS row_num
      FROM customer_order_line
      WHERE organization_id = ${organizationId}
        AND order_id IN (${sql.join(orderIds.map((id) => sql`${id}`), sql`, `)})
    ) ranked
    JOIN customer_order_line l ON l.id = ranked.id AND l.organization_id = ${organizationId}
    JOIN inventory_item i ON i.id = l.inventory_item_id AND i.organization_id = ${organizationId}
    WHERE ranked.row_num <= 3
    ORDER BY l.order_id, l.id
  `);
  for (const f of filas as unknown as Array<{orderId:string; inventoryItemId:string; name:string; quantity:number; imageAssetId:string|null; icon:string|null; imageFit:string|null; imageBg:string|null; lineCount:number}>) {
    const entrada = resumen.get(f.orderId) ?? { lines: [], lineCount: f.lineCount };
    entrada.lines.push({
      inventoryItemId: f.inventoryItemId, name: f.name, quantity: f.quantity,
      imageUrl: urlDeImagenDeArticulo(f.imageAssetId), icon: f.icon,
      imageFit: f.imageFit, imageBg: f.imageBg,
    });
    resumen.set(f.orderId, entrada);
  }
  return resumen;
}
