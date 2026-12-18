import { inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/** Lo abonado (sin anulados) de cada pedido de la lista. */
export async function abonadoPorPedido(organizationId: string, orderIds: string[]) {
  const p = schema.orderPayment;
  if (orderIds.length === 0) return new Map<string, number>();
  const filas = await getDb()
    .select({ orderId: p.orderId, total: sql<string>`coalesce(sum(${p.amountMinor}) filter (where ${p.voidedAt} is null), 0)` })
    .from(p)
    .where(scoped(p.organizationId, organizationId, inArray(p.orderId, orderIds)))
    .groupBy(p.orderId);
  return new Map(filas.map((f) => [f.orderId, Number(f.total)]));
}

/** Teléfono de cada contacto, para las etiquetas. */
export async function telefonoPorContacto(organizationId: string, contactIds: string[]) {
  const c = schema.contact;
  if (contactIds.length === 0) return new Map<string, string | null>();
  const filas = await getDb().select({ id: c.id, phone: c.phone }).from(c)
    .where(scoped(c.organizationId, organizationId, inArray(c.id, [...new Set(contactIds)])));
  return new Map(filas.map((f) => [f.id, f.phone]));
}
