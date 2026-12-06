import { withAuth, apiError } from "@/lib/api";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { normalizeOrderId } from "@/lib/pedidos";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await context.params;
  /**
   * 080 — El dueño puede teclear el ID corto en minúsculas o confundiendo
   * `o`/`0` e `i`/`l`/`1`. Primero se busca el valor exacto (así los IDs
   * viejos con letras ambiguas siguen resolviendo) y solo si no aparece se
   * compara sin distinguir mayúsculas contra la forma normalizada.
   */
  const normalizado = normalizeOrderId(id);
  const buscar = (condicion: SQL) =>
    getDb().select({
      order: schema.customerOrder, contactName: schema.contact.name,
    }).from(schema.customerOrder).innerJoin(schema.contact, and(
      eq(schema.customerOrder.contactId, schema.contact.id),
      eq(schema.customerOrder.organizationId, schema.contact.organizationId)
    )).where(scoped(
      schema.customerOrder.organizationId, session.organizationId, condicion
    )).limit(1);
  let [record] = await buscar(eq(schema.customerOrder.id, id));
  if (!record) {
    [record] = await buscar(sql`lower(${schema.customerOrder.id}) = ${normalizado}`);
  }
  if (!record) return apiError(404, "not_found", "Pedido no encontrado");
  const orderId = record.order.id;
  const [lines, history] = await Promise.all([
    getDb().select().from(schema.customerOrderLine).where(scoped(
      schema.customerOrderLine.organizationId, session.organizationId,
      eq(schema.customerOrderLine.orderId, orderId)
    )),
    getDb().select().from(schema.orderStatusEvent).where(scoped(
      schema.orderStatusEvent.organizationId, session.organizationId,
      eq(schema.orderStatusEvent.orderId, orderId)
    )).orderBy(asc(schema.orderStatusEvent.occurredAt)),
  ]);
  return Response.json({ order: { ...record.order, contactName: record.contactName }, lines, history });
});
