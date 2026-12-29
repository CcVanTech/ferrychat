import { inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { ESTADOS_CON_COBRO, resumenDeCobro } from "@/lib/cobro";
import { sumaDeAbonos } from "@/server/orders/pagos";

type Db = ReturnType<typeof getDb>;

/**
 * 091 — Saldo total pendiente por contacto (centavos enteros).
 *
 * Reutiliza la definición de T2 sin reimplementarla: suma los pedidos que T2
 * considera cobrables (`ESTADOS_CON_COBRO` = Confirmado, Preparando, Entregado)
 * y, para cada uno, aplica `resumenDeCobro` sobre el pagado que calcula
 * `sumaDeAbonos` (el SQL de T2, que ya excluye abonos anulados). Una sola
 * consulta por lote, con `inArray(contactId, …)`: no hay una consulta por
 * contacto. El saldo es 0 (y no se incluye) para contactos sin pedidos o sin
 * saldo.
 */
export async function saldoPorContacto(
  organizationId: string,
  contactIds: string[],
  db: Db = getDb()
): Promise<Map<string, number>> {
  const { customerOrder: pedido } = schema;
  if (contactIds.length === 0) return new Map();

  const filas = await db
    .select({
      contactId: pedido.contactId,
      totalMinor: pedido.totalMinor,
      pagadoMinor: sumaDeAbonos(organizationId, pedido.id),
    })
    .from(pedido)
    .where(
      scoped(
        pedido.organizationId,
        organizationId,
        inArray(pedido.contactId, contactIds),
        inArray(pedido.status, [...ESTADOS_CON_COBRO])
      )
    );

  const saldo = new Map<string, number>();
  for (const fila of filas) {
    const { saldoMinor } = resumenDeCobro(fila.totalMinor, [{ amountMinor: fila.pagadoMinor }]);
    if (saldoMinor > 0) {
      saldo.set(fila.contactId, (saldo.get(fila.contactId) ?? 0) + saldoMinor);
    }
  }
  return saldo;
}
