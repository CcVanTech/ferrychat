import { desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/** Directorio de clientes con lo que la tabla muestra. */
export async function directorio(organizationId: string) {
  const c = schema.contact;
  const db = getDb();
  const [contactos, etapas, pedidos, chats] = await Promise.all([
    db.select({
      id: c.id, name: c.name, phone: c.phone, notes: c.notes, origin: c.origin,
      taxId: c.taxId, email: c.email, city: c.city, company: c.company,
      archivedAt: c.archivedAt, createdAt: c.createdAt,
    }).from(c).where(scoped(c.organizationId, organizationId)).orderBy(desc(c.updatedAt)).limit(1000),
    db.select({ contactId: schema.lead.contactId, stageName: schema.pipelineStage.name })
      .from(schema.lead)
      .innerJoin(schema.pipelineStage, eq(schema.pipelineStage.id, schema.lead.stageId))
      .where(scoped(schema.lead.organizationId, organizationId)),
    db.select({ contactId: schema.customerOrder.contactId, n: sql<number>`count(*)::int` })
      .from(schema.customerOrder)
      .where(scoped(schema.customerOrder.organizationId, organizationId, sql`${schema.customerOrder.status} <> 'cancelado'`))
      .groupBy(schema.customerOrder.contactId),
    db.select({ contactId: schema.conversation.contactId })
      .from(schema.conversation)
      .where(scoped(schema.conversation.organizationId, organizationId, eq(schema.conversation.isTest, false))),
  ]);
  const conChat = new Set(chats.map((x) => x.contactId));
  const etapa = new Map(etapas.map((e) => [e.contactId, e.stageName]));
  const cuenta = new Map(pedidos.map((p) => [p.contactId, p.n]));
  return contactos.map((x) => ({ ...x, stageName: etapa.get(x.id) ?? null, orders: cuenta.get(x.id) ?? 0, hasChat: conChat.has(x.id) }));
}

/** Pedidos (los últimos 500) con sus líneas y lo abonado: historial y ventas. */
export async function compras(organizationId: string) {
  const o = schema.customerOrder;
  const db = getDb();
  const pedidos = await db
    .select({
      id: o.id, contactId: o.contactId, contactName: schema.contact.name, taxId: schema.contact.taxId,
      origin: schema.contact.origin, status: o.status, deliveryType: o.deliveryType,
      totalMinor: o.totalMinor, currency: o.currency, createdAt: o.createdAt,
      promoCode: o.promoCode, discountMinor: o.discountMinor,
    })
    .from(o)
    .innerJoin(schema.contact, eq(o.contactId, schema.contact.id))
    .where(scoped(o.organizationId, organizationId))
    .orderBy(desc(o.createdAt))
    .limit(500);
  if (pedidos.length === 0) return [];
  const ids = pedidos.map((p) => p.id);
  const l = schema.customerOrderLine;
  const p = schema.orderPayment;
  const [lineas, abonos] = await Promise.all([
    db.select({ orderId: l.orderId, name: l.name, quantity: l.quantity })
      .from(l).where(scoped(l.organizationId, organizationId, inArray(l.orderId, ids))),
    db.select({ orderId: p.orderId, amountMinor: p.amountMinor, voidedAt: p.voidedAt })
      .from(p).where(scoped(p.organizationId, organizationId, inArray(p.orderId, ids))),
  ]);
  return pedidos.map((x) => ({
    ...x,
    productos: lineas.filter((y) => y.orderId === x.id).map((y) => `${y.name} ×${y.quantity}`).join(", "),
    paidMinor: abonos.filter((y) => y.orderId === x.id && !y.voidedAt).reduce((s, y) => s + y.amountMinor, 0),
  }));
}
