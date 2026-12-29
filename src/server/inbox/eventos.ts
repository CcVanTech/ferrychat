import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { folioPedido, textoEventoEtapa, textoEventoPedido, textoTraspaso, textoVuelta, type EventoHiloDto } from "@/lib/eventos-hilo";
import { pedidosEnabled } from "@/server/orders/flag";
import { vueltasDeConversacion } from "@/server/inbox/reactivacion";

/**
 * 054 — Los eventos del hilo de una conversación, por hora: los cambios de
 * etapa de su lead (de `lead_stage_event`) y el traspaso vigente a una
 * persona. `null` si la conversación no es de la organización.
 */
export async function eventosDeConversacion(
  organizationId: string,
  conversationId: string,
  opts: { agenteIa?: boolean } = {}
): Promise<EventoHiloDto[] | null> {
  const agenteIa = opts.agenteIa !== false;
  const db = getDb();
  const convRows = await db
    .select({
      contactId: schema.conversation.contactId,
      isTest: schema.conversation.isTest,
      handoffAt: schema.conversation.handoffAt,
      handoffReason: schema.conversation.handoffReason,
    })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  const conv = convRows[0];
  if (!conv) return null;

  const eventos: EventoHiloDto[] = [];

  // El Laboratorio no tiene lead en el embudo (D5).
  if (!conv.isTest) {
    const filas = await db
      .select({
        id: schema.leadStageEvent.id,
        fromStageName: schema.leadStageEvent.fromStageName,
        toStageName: schema.leadStageEvent.toStageName,
        lossReason: schema.leadStageEvent.lossReason,
        source: schema.leadStageEvent.source,
        occurredAt: schema.leadStageEvent.occurredAt,
        // Solo el nombre: ni el correo ni el id de quien lo movió (D5).
        actorNombre: schema.user.name,
      })
      .from(schema.leadStageEvent)
      .leftJoin(schema.user, eq(schema.leadStageEvent.actorUserId, schema.user.id))
      .where(
        scoped(
          schema.leadStageEvent.organizationId,
          organizationId,
          and(
            eq(schema.leadStageEvent.contactId, conv.contactId),
            // Una fecha sembrada en una migración no se observó (D1).
            eq(schema.leadStageEvent.approximate, false)
          )
        )
      )
      .orderBy(asc(schema.leadStageEvent.occurredAt));
    for (const f of filas) {
      eventos.push({
        id: f.id,
        tipo: "etapa",
        texto: textoEventoEtapa(f, agenteIa),
        createdAt: f.occurredAt.toISOString(),
      });
    }
  }

  // 080: los pedidos de esta conversación (estado y cambios), sin texto de PII.
  if (!conv.isTest && pedidosEnabled()) {
    eventos.push(...(await eventosDePedidos(organizationId, conversationId)));
  }

  // 076: cada vez que la IA volvió sola, con la pausa que terminó. Al volver
  // se borra `handoff_at`: sin esto el hilo ya no diría que hubo una persona.
  for (const v of await vueltasDeConversacion(organizationId, conversationId)) {
    if (v.pausadaDesde) {
      eventos.push({
        id: `traspaso-${v.id}`,
        tipo: "traspaso",
        texto: textoTraspaso(v.motivoPausa, agenteIa),
        createdAt: v.pausadaDesde.toISOString(),
      });
    }
    eventos.push({
      id: v.id,
      tipo: "vuelta",
      texto: textoVuelta(v.motivo, v.horas, agenteIa),
      createdAt: v.occurredAt.toISOString(),
    });
  }

  if (conv.handoffAt) {
    eventos.push({
      id: `traspaso-${conversationId}`,
      tipo: "traspaso",
      texto: textoTraspaso(conv.handoffReason, agenteIa),
      createdAt: conv.handoffAt.toISOString(),
    });
  }

  return eventos.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function eventosDePedidos(organizationId: string, conversationId: string): Promise<EventoHiloDto[]> {
  const db = getDb();
  const out: EventoHiloDto[] = [];
  const estados = await db
    .select({
      id: schema.orderStatusEvent.id,
      orderId: schema.orderStatusEvent.orderId,
      estadoAnterior: schema.orderStatusEvent.fromStatus,
      estado: schema.orderStatusEvent.toStatus,
      occurredAt: schema.orderStatusEvent.occurredAt,
      actorNombre: schema.user.name,
    })
    .from(schema.orderStatusEvent)
    .innerJoin(schema.customerOrder, eq(schema.orderStatusEvent.orderId, schema.customerOrder.id))
    .leftJoin(schema.user, eq(schema.orderStatusEvent.actorUserId, schema.user.id))
    .where(
      scoped(
        schema.orderStatusEvent.organizationId,
        organizationId,
        and(
          eq(schema.customerOrder.organizationId, organizationId),
          eq(schema.customerOrder.conversationId, conversationId)
        )
      )
    );
  for (const f of estados) {
    out.push({
      id: f.id,
      tipo: "pedido",
      texto: textoEventoPedido({
        folio: folioPedido(f.orderId), estado: f.estado,
        estadoAnterior: f.estadoAnterior, actorNombre: f.actorNombre,
      }),
      createdAt: f.occurredAt.toISOString(),
    });
  }
  const cambios = await db
    .select({
      id: schema.orderChangeEvent.id,
      orderId: schema.orderChangeEvent.orderId,
      kind: schema.orderChangeEvent.kind,
      occurredAt: schema.orderChangeEvent.occurredAt,
      actorNombre: schema.user.name,
    })
    .from(schema.orderChangeEvent)
    .innerJoin(schema.customerOrder, eq(schema.orderChangeEvent.orderId, schema.customerOrder.id))
    .leftJoin(schema.user, eq(schema.orderChangeEvent.actorUserId, schema.user.id))
    .where(
      scoped(
        schema.orderChangeEvent.organizationId,
        organizationId,
        and(
          eq(schema.customerOrder.organizationId, organizationId),
          eq(schema.customerOrder.conversationId, conversationId)
        )
      )
    );
  for (const f of cambios) {
    out.push({
      id: f.id,
      tipo: "pedido",
      texto: textoEventoPedido({ folio: folioPedido(f.orderId), cambio: f.kind, actorNombre: f.actorNombre }),
      cambio: f.kind,
      createdAt: f.occurredAt.toISOString(),
    });
  }
  return out;
}
