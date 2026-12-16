import { desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { ESTADOS_CON_ALERTA, type SaldoPendiente } from "@/lib/saldos";

/** Pedidos con saldo del negocio, del más reciente al más viejo. */
export async function saldosPendientes(organizationId: string): Promise<SaldoPendiente[]> {
  const o = schema.customerOrder;
  const p = schema.orderPayment;
  const abonado = sql<string>`coalesce((select sum(${p.amountMinor}) from ${p}
    where ${p.organizationId} = ${organizationId} and ${p.orderId} = "customer_order"."id"
    and ${p.voidedAt} is null), 0)`;
  const filas = await getDb()
    .select({
      orderId: o.id,
      contactId: o.contactId,
      contactName: schema.contact.name,
      conversationId: o.conversationId,
      totalMinor: o.totalMinor,
      currency: o.currency,
      abonado,
    })
    .from(o)
    .innerJoin(schema.contact, eq(o.contactId, schema.contact.id))
    .where(scoped(o.organizationId, organizationId, inArray(o.status, [...ESTADOS_CON_ALERTA]), sql`${o.totalMinor} > ${abonado}`))
    .orderBy(desc(o.createdAt))
    .limit(200);
  return filas.map(({ abonado: pagado, ...f }) => ({ ...f, saldoMinor: f.totalMinor - Number(pagado) }));
}
