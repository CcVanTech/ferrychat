import { asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isChannel, type Channel } from "@/lib/channels";
import {
  aFecha,
  esperaConVentana,
  esperaDesdeSql,
  ventanaContestableAbiertaSql,
} from "@/server/inbox/esperando";

/**
 * 113 — Lo mínimo que necesita el menú (y «Esperando») sin bajar la lista
 * completa: no leídos, chats sin leer y quién espera a una persona.
 *
 * Todo se agrega en SQL sobre la organización de la sesión, sin `is_test`.
 * La regla de quién espera es la MISMA de `esperando.ts`: el `esperaDesdeSql`
 * corre en la base y el DTO pasa por `esperaConVentana`, igual que la lista.
 */

export type ResumenConversacionesDto = {
  /** Suma de `unread_count` de las conversaciones reales. */
  noLeidos: number;
  /** Conversaciones con `unread_count > 0`. */
  chatsSinLeer: number;
  /** Todas las conversaciones reales de la organización. */
  total: number;
  /** Conversaciones reales por canal (solo los canales con alguna). */
  porCanal: Partial<Record<Channel, number>>;
  esperando: {
    total: number;
    /** El `desde` más antiguo (el que más lleva esperando), o null. */
    masAntiguoDesde: string | null;
    /** Los clientes que esperan, del que más lleva al que menos. */
    clientes: Array<{ id: string; nombre: string; desde: string; hasta: string }>;
  };
};

async function conteosConversaciones(organizationId: string) {
  const c = schema.conversation;

  const [conteo] = await getDb()
    .select({
      noLeidos: sql<number>`coalesce(sum(${c.unreadCount}), 0)`.mapWith(Number),
      chatsSinLeer: sql<number>`count(*) filter (where ${c.unreadCount} > 0)`.mapWith(
        Number
      ),
      total: sql<number>`count(*)`.mapWith(Number),
    })
    .from(c)
    .where(scoped(c.organizationId, organizationId, eq(c.isTest, false)));

  return conteo ?? { noLeidos: 0, chatsSinLeer: 0, total: 0 };
}

/** Misma insignia de Bandeja, sin consultar nombres ni esperas. */
export async function contarMensajesSinLeer(organizationId: string): Promise<number> {
  return (await conteosConversaciones(organizationId)).noLeidos;
}

export async function resumenConversaciones(
  organizationId: string,
  ahora: Date = new Date()
): Promise<ResumenConversacionesDto> {
  const db = getDb();
  const c = schema.conversation;
  const conteo = await conteosConversaciones(organizationId);
  const filasCanal = await db
    .select({
      channel: c.channel,
      total: sql<number>`count(*)`.mapWith(Number),
    })
    .from(c)
    .where(scoped(c.organizationId, organizationId, eq(c.isTest, false)))
    .groupBy(c.channel);
  const porCanal: Partial<Record<Channel, number>> = {};
  for (const fila of filasCanal) {
    if (isChannel(fila.channel)) porCanal[fila.channel] = fila.total;
  }

  const filas = await db
    .select({
      id: c.id,
      nombre: schema.contact.name,
      channel: c.channel,
      lastInboundAt: c.lastInboundAt,
      esperaDesde: esperaDesdeSql({ ahora }),
    })
    .from(c)
    .innerJoin(
      schema.contact,
      eq(c.contactId, schema.contact.id)
    )
    .where(
      scoped(
        c.organizationId,
        organizationId,
        eq(c.isTest, false),
        sql`${esperaDesdeSql({ ahora })} is not null`,
        ventanaContestableAbiertaSql(ahora)
      )
    )
    .orderBy(asc(sql`(${esperaDesdeSql({ ahora })})::timestamp`), asc(c.id));

  const clientes: ResumenConversacionesDto["esperando"]["clientes"] = [];
  for (const fila of filas) {
    const espera = esperaConVentana(
      { channel: fila.channel as Channel, lastInboundAt: fila.lastInboundAt },
      aFecha(fila.esperaDesde),
      { ahora }
    );
    if (!espera) continue;
    clientes.push({
      id: fila.id,
      nombre: fila.nombre,
      desde: espera.desde,
      hasta: espera.hasta,
    });
  }
  clientes.sort(
    (a, b) => Date.parse(a.desde) - Date.parse(b.desde) || a.id.localeCompare(b.id)
  );

  return {
    ...conteo,
    porCanal,
    esperando: {
      total: clientes.length,
      masAntiguoDesde: clientes[0]?.desde ?? null,
      clientes,
    },
  };
}
