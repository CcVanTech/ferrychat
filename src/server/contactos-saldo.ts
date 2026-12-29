import { desc, inArray, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { resumenDeCobro } from "@/lib/cobro";
import type { SaldosPorContacto } from "@/lib/saldos-directorio";
import { pedidoConSaldo, sumaDeAbonos } from "@/server/orders/pagos";

type Db = ReturnType<typeof getDb>;

/**
 * 091/134 — Pedidos con saldo, agrupados por contacto, en UNA consulta: de los
 * `contactIds` dados o de toda la organización si se omiten. La regla es la de
 * Pedidos (`pedidoConSaldo`: cobrables y con total mayor que los abonos no
 * anulados) y el importe sale de `resumenDeCobro`.
 */
export async function pedidosConSaldoPorContacto(
  organizationId: string,
  contactIds?: string[],
  db: Db = getDb()
): Promise<SaldosPorContacto> {
  const { customerOrder: pedido } = schema;
  if (contactIds && contactIds.length === 0) return {};

  const filas = await db
    .select({
      id: pedido.id,
      contactId: pedido.contactId,
      currency: pedido.currency,
      totalMinor: pedido.totalMinor,
      pagadoMinor: sumaDeAbonos(organizationId, pedido.id),
    })
    .from(pedido)
    .where(
      scoped(
        pedido.organizationId,
        organizationId,
        isNotNull(pedido.contactId),
        contactIds ? inArray(pedido.contactId, contactIds) : undefined,
        pedidoConSaldo(organizationId)
      )
    )
    .orderBy(desc(pedido.createdAt), desc(pedido.id));

  const porContacto: SaldosPorContacto = {};
  for (const fila of filas) {
    const { saldoMinor } = resumenDeCobro(fila.totalMinor, [{ amountMinor: fila.pagadoMinor }]);
    (porContacto[fila.contactId!] ??= []).push({ id: fila.id, currency: fila.currency, saldoMinor });
  }
  return porContacto;
}

/**
 * 091 — Saldo total pendiente por contacto (centavos enteros), para el
 * directorio. Un contacto sin saldo no aparece.
 */
export async function saldoPorContacto(
  organizationId: string,
  contactIds: string[],
  db: Db = getDb()
): Promise<Map<string, number>> {
  const porContacto = await pedidosConSaldoPorContacto(organizationId, contactIds, db);
  return new Map(
    Object.entries(porContacto).map(([id, pedidos]) => [id, pedidos.reduce((s, p) => s + p.saldoMinor, 0)])
  );
}
