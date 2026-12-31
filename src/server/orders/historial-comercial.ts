import { alias } from "drizzle-orm/pg-core";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { notLabContact } from "@/server/analytics/shared";

/**
 * 118 — Lectura segura del historial comercial de pedidos cerrados sin
 * identidad. El modelo todavía no admite `contact_id` nulo (0054): estas
 * piezas preparan la lectura para cuando una migración aditiva posterior lo
 * permita, sin tocar el esquema ni ejecutar ningún borrado.
 *
 * Reglas de lectura:
 *  - Un contacto vinculado solo cuenta si pertenece a la MISMA organización.
 *  - Un pedido solo se considera desvinculado de forma autorizada cuando
 *    `contact_id IS NULL` y su estado es cerrado (entregado o cancelado).
 *  - Un contacto faltante o ajeno (contact_id no nulo sin fila en la org) o un
 *    pedido abierto sin contacto es corrupción: NO se lee como desvinculado.
 *  - Los campos copiados de identidad, dirección, notas y referencias apenas
 *    se proyectan para un pedido sin identidad; el resto de hechos comerciales
 *    (importes, moneda, líneas, fechas, estados) se conserva.
 */

export const ESTADOS_CERRADOS_DE_PEDIDO = ["entregado", "cancelado"] as const;
export type EstadoCerradoDePedido = (typeof ESTADOS_CERRADOS_DE_PEDIDO)[number];

const { customerOrder: pedido, contact } = schema;

export function esEstadoCerrado(status: string): status is EstadoCerradoDePedido {
  return (ESTADOS_CERRADOS_DE_PEDIDO as readonly string[]).includes(status);
}

/** Join de contacto acotado al tenant: nunca une una fila de otra organización. */
export function condicionContactoDelPedido(organizationId: string): SQL {
  return scoped(contact.organizationId, organizationId, eq(contact.id, pedido.contactId));
}

/**
 * Filtro para usar después de `LEFT JOIN contact` con
 * `condicionContactoDelPedido`. Deja pasar el pedido con contacto válido o el
 * pedido cerrado explícitamente desvinculado; excluye vínculos corruptos.
 */
export function pedidoLegibleComercial(): SQL {
  return sql`(${contact.id} is not null or (${isNull(pedido.contactId)} and ${pedido.status} in ('entregado', 'cancelado')))`;
}

/** Variante para consultas sin JOIN a contact cuando se consulta el vínculo por subconsulta. */
export function pedidoLegibleSinJoin(organizationId: string): SQL {
  return sql`(
    ${pedido.contactId} is null and ${pedido.status} in ('entregado', 'cancelado')
    or exists (
      select 1 from "contact" c
      where c."id" = ${pedido.contactId}
        and c."organization_id" = ${organizationId}
    )
  )`;
}

/** Lectura comercial sin Laboratorio para Resultados y la insignia de Pedidos. */
export function visibleSinLab(organizationId: string): SQL {
  const conv = alias(schema.conversation, "conv_pedido");
  // `pedido.conversationId` calificado incluso dentro de un SELECT de una tabla.
  const conversacionDelPedido = sql.raw(`"customer_order"."conversation_id"`);
  return and(
    pedidoLegibleSinJoin(organizationId),
    notLabContact(pedido.contactId, organizationId),
    sql`not exists (
      select 1 from ${schema.conversation} conv_pedido
      where ${scoped(conv.organizationId, organizationId, sql`${conv.id} = ${conversacionDelPedido}`, eq(conv.isTest, true))}
    )`
  )!;
}

export type CamposSensiblesDelPedido = {
  contactId: string | null;
  conversationId?: string | null;
  deliveryAddress?: string | null;
  deliveryAddressId?: string | null;
  note?: string | null;
  paymentFollowUpNote?: string | null;
  promoCode?: string | null;
};

/** Proyección comercial: conserva importes/líneas/fechas y oculta copias de identidad. */
export function proyectarPedidoComercial<T extends CamposSensiblesDelPedido>(order: T): T {
  if (order.contactId !== null) return order;
  return {
    ...order,
    contactId: null,
    ...("conversationId" in order ? { conversationId: null } : {}),
    ...("deliveryAddress" in order ? { deliveryAddress: null } : {}),
    ...("deliveryAddressId" in order ? { deliveryAddressId: null } : {}),
    ...("note" in order ? { note: null } : {}),
    ...("paymentFollowUpNote" in order ? { paymentFollowUpNote: null } : {}),
    ...("promoCode" in order ? { promoCode: null } : {}),
  };
}

export type AbonoComercial = {
  reference: string | null;
  voidReason: string | null;
};

/** En un pedido sin identidad, la referencia y el motivo de anulación no viajan. */
export function proyectarAbonoComercial<T extends AbonoComercial>(abono: T, sinIdentidad: boolean): T {
  if (!sinIdentidad) return abono;
  return { ...abono, reference: null, voidReason: null };
}

/** La devolución mantiene importe/método/fechas; se omiten textos libres personales. */
export function proyectarDevolucionComercial<T extends { reference: string | null; reason?: string | null; voidReason: string | null }>(
  devolucion: T,
  sinIdentidad: boolean
): T {
  if (!sinIdentidad) return devolucion;
  return { ...devolucion, reference: null, voidReason: null, ...("reason" in devolucion ? { reason: null } : {}) };
}

/**
 * Comprueba si un pedido enlazado proviene del Laboratorio (conversación de
 * prueba o contacto cuya única conversación es de prueba). Un ejecutor futuro
 * DEBE bloquear su desvinculación: al perder `contact_id`/`conversation_id`
 * esa procedencia ya no sería demostrable y el pedido se volvería «real» en
 * Resultados. Esta función no borra ni modifica nada.
 */
export async function pedidoConOrigenDeLaboratorio(
  db: Pick<ReturnType<typeof import("@/lib/db").getDb>, "execute">,
  organizationId: string,
  orderId: string
): Promise<boolean> {
  const filas = await db.execute(sql`
    select exists (
      select 1 from "customer_order" o
      left join "conversation" c
        on c."id" = o."conversation_id" and c."organization_id" = o."organization_id"
      left join "contact" k
        on k."id" = o."contact_id" and k."organization_id" = o."organization_id"
      where o."organization_id" = ${organizationId}
        and o."id" = ${orderId}
        and (
          c."is_test" = true
          or (
            k."id" is not null
            and not exists (
              select 1 from "conversation" real_conv
              where real_conv."contact_id" = k."id"
                and real_conv."organization_id" = k."organization_id"
                and real_conv."is_test" = false
            )
            and exists (
              select 1 from "conversation" lab_conv
              where lab_conv."contact_id" = k."id"
                and lab_conv."organization_id" = k."organization_id"
                and lab_conv."is_test" = true
            )
          )
        )
    ) as lab
  `);
  const fila = (filas as unknown as Array<{ lab?: boolean | string }>)[0];
  return fila?.lab === true || fila?.lab === "t";
}
