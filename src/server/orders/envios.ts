import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { resumenDeCobro } from "@/lib/cobro";
import { ESTADOS_DE_DESPACHO, esEnvioElegible, type CambioDeEnvio } from "@/lib/envios";
import { sumaDeAbonos } from "@/server/orders/pagos";

/** 092 — Envíos: pedidos a domicilio por despachar y cambios de día / estado de envío. */

const { customerOrder: pedido, contact } = schema;

/**
 * Pedidos a domicilio en Confirmado o Preparando, del más próximo al más tardío
 * (día de despacho; sin día, al final) y luego por antigüedad. No pagina: son
 * los que están por salir. El cobro se informa, no se interpreta.
 */
export async function listarEnvios(organizationId: string) {
  const filas = await getDb().select({
    order: pedido,
    contactName: contact.name,
    contactPhone: contact.phone,
    pagadoMinor: sumaDeAbonos(organizationId, pedido.id),
  }).from(pedido)
    .innerJoin(contact, scoped(contact.organizationId, organizationId, eq(contact.id, pedido.contactId)))
    .where(scoped(pedido.organizationId, organizationId,
      eq(pedido.deliveryType, "domicilio"), inArray(pedido.status, [...ESTADOS_DE_DESPACHO])))
    .orderBy(sql`coalesce(${pedido.shipDate}, ${pedido.deliveryDate}) asc nulls last`, asc(pedido.createdAt), asc(pedido.id));
  return filas.map(({ order, contactName, contactPhone, pagadoMinor }) => ({
    id: order.id,
    contactId: order.contactId,
    contactName,
    contactPhone,
    status: order.status,
    deliveryType: order.deliveryType,
    deliveryAddress: order.deliveryAddress,
    deliveryDate: order.deliveryDate,
    shipDate: order.shipDate,
    shipmentState: order.shipmentState,
    currency: order.currency,
    totalMinor: order.totalMinor,
    cobro: resumenDeCobro(order.totalMinor, [{ amountMinor: pagadoMinor }]),
  }));
}

export type ResultadoDeCambioDeEnvio =
  | { ok: true; orders: Array<{ id: string; shipDate: string | null; shipmentState: "pendiente" | "en_camino"; status: string }> }
  | { ok: false; reason: "not_found" | "no_elegible"; orderIds: string[] };

/**
 * Fija el día de despacho y/o el estado de envío de uno o varios pedidos, todo
 * o nada: si alguno no existe en la organización, no es a domicilio o no está
 * en Confirmado/Preparando, no cambia ninguno. NUNCA toca `status`.
 */
export async function cambiarEnvios(
  input: CambioDeEnvio & { organizationId: string }
): Promise<ResultadoDeCambioDeEnvio> {
  const { organizationId, orderIds, shipDate, shipmentState } = input;
  return getDb().transaction(async (tx) => {
    // Bloqueo en orden estable: dos cambios en bloque que se cruzan no se interbloquean.
    const filas = await tx.select({ id: pedido.id, status: pedido.status, deliveryType: pedido.deliveryType })
      .from(pedido)
      .where(scoped(pedido.organizationId, organizationId, inArray(pedido.id, orderIds)))
      .orderBy(sql`${pedido.id} collate "C"`)
      .for("update");
    const encontrados = new Set(filas.map((f) => f.id));
    const faltan = orderIds.filter((id) => !encontrados.has(id));
    if (faltan.length > 0) return { ok: false, reason: "not_found", orderIds: faltan } as const;
    const noElegibles = filas.filter((f) => !esEnvioElegible(f)).map((f) => f.id);
    if (noElegibles.length > 0) return { ok: false, reason: "no_elegible", orderIds: noElegibles } as const;
    const actualizados = await tx.update(pedido).set({
      ...(shipDate !== undefined && { shipDate }),
      ...(shipmentState !== undefined && { shipmentState }),
      updatedAt: new Date(),
    }).where(scoped(pedido.organizationId, organizationId, inArray(pedido.id, orderIds)))
      .returning({ id: pedido.id, shipDate: pedido.shipDate, shipmentState: pedido.shipmentState, status: pedido.status });
    return { ok: true, orders: actualizados } as const;
  }, { isolationLevel: "read committed" });
}
