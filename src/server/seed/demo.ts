import { and, eq, inArray } from "drizzle-orm";
import type { getDb } from "@/lib/db";
import { schema } from "@/lib/db";
import { newId, newOrderId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { bloquearFamilias } from "@/server/orders/familias";
import { normalizeBranding, type Branding } from "@/lib/branding";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { ivaDe } from "@/lib/pedidos";
import { normalizarNombreCategoria } from "@/lib/inventario-categorias";
import { esClaveIcono } from "@/lib/inventario-iconos";
import {
  AJUSTE_IMAGEN_POR_DEFECTO,
  FONDO_POR_DEFECTO,
  esFondoArticulo,
} from "@/lib/inventario-apariencia";
import { claveDeCiclo, type EstadoPedido } from "@/lib/pedidos-transiciones";
import { AGENCIA } from "./demos/agencia";
import { FERRETERIA } from "./demos/ferreteria";
import { FERRETERIA_EC } from "./demos/ferreteria-ec";
import type { Demo, DemoArticulo, DemoClave, DemoPedido } from "./demos/tipos";

/**
 * Negocios de demostración (FR-075).
 *
 * `seedDemo` acepta el negocio a sembrar. `pnpm seed --cliente ferreteria --reset`,
 * `pnpm seed --cliente ferreteria-ec --reset` y
 * `pnpm seed --cliente agencia --reset` llaman a este módulo con `--reset`, que borra los datos
 * de dominio de la organización (contactos, conversaciones, leads, citas,
 * inventario, pedidos, Laboratorio, respuestas rápidas y KB) y vuelve a
 * sembrar. No borra la organización, el usuario, la marca, la IA ni el
 * pipeline.
 *
 * El hueco de garantías/devoluciones de la ferretería es INTENCIONAL: el
 * Laboratorio encuentra algo real en la primera corrida.
 */

type Db = ReturnType<typeof getDb>;

export type { Demo, DemoClave } from "./demos/tipos";

const HOURS = 60 * 60 * 1000;

export const DEMOS: Record<DemoClave, Demo> = {
  ferreteria: FERRETERIA,
  "ferreteria-ec": FERRETERIA_EC,
  agencia: AGENCIA,
};

export function demoPorClave(clave: string | undefined): Demo {
  const normalizada = (clave ?? "ferreteria").trim().toLowerCase();
  if (normalizada in DEMOS) return DEMOS[normalizada as DemoClave];
  throw new Error(
    `Demo desconocida: ${clave}. Usa "ferreteria", "ferreteria-ec" o "agencia".`
  );
}

/**
 * Borra los datos de dominio de la organización. No toca organización,
 * usuario, marca, IA, pipeline ni etapas.
 *
 * El orden importa: `inventory_movement` referencia pedido y artículo con
 * `restrict` y `customer_order.contact_id` también es `restrict`, así que los
 * movimientos y los pedidos se borran antes que contactos y artículos.
 */
async function resetDomain(db: Db, organizationId: string): Promise<void> {
  await db.delete(schema.message).where(eq(schema.message.organizationId, organizationId));
  await db
    .delete(schema.conversationNote)
    .where(eq(schema.conversationNote.organizationId, organizationId));
  await db.delete(schema.booking).where(eq(schema.booking.organizationId, organizationId));
  // 094 — canjes primero y luego códigos (las selecciones caen por cascade).
  await db.delete(schema.promoRedemption).where(eq(schema.promoRedemption.organizationId, organizationId));
  await db.delete(schema.promoCode).where(eq(schema.promoCode.organizationId, organizationId));
  await db.delete(schema.inventoryMovement).where(eq(schema.inventoryMovement.organizationId, organizationId));
  await db.delete(schema.orderStatusEvent).where(eq(schema.orderStatusEvent.organizationId, organizationId));
  await db.delete(schema.customerOrderLine).where(eq(schema.customerOrderLine.organizationId, organizationId));
  await db.delete(schema.customerOrder).where(eq(schema.customerOrder.organizationId, organizationId));
  await db
    .delete(schema.inventoryImportBackup)
    .where(eq(schema.inventoryImportBackup.organizationId, organizationId));
  await db.transaction(async (tx) => {
    await bloquearFamilias(tx, organizationId);
    await tx.delete(schema.inventoryItem).where(scoped(schema.inventoryItem.organizationId, organizationId));
    await tx.delete(schema.inventoryFamily).where(scoped(schema.inventoryFamily.organizationId, organizationId));
  });
  // `inventory_item.category_id` no tiene `on delete`: las categorías van
  // después de los artículos y son del seed (se recrean con su ícono).
  await db
    .delete(schema.inventoryCategory)
    .where(eq(schema.inventoryCategory.organizationId, organizationId));
  await db
    .delete(schema.conversation)
    .where(eq(schema.conversation.organizationId, organizationId));
  await db.delete(schema.lead).where(eq(schema.lead.organizationId, organizationId));
  await db.delete(schema.contact).where(eq(schema.contact.organizationId, organizationId));
  await db
    .delete(schema.agentTestCase)
    .where(eq(schema.agentTestCase.organizationId, organizationId));
  await db
    .delete(schema.agentTestRun)
    .where(eq(schema.agentTestRun.organizationId, organizationId));
  await db.delete(schema.quickReply).where(eq(schema.quickReply.organizationId, organizationId));
  await db.delete(schema.kbEntry).where(eq(schema.kbEntry.organizationId, organizationId));
  // Las ubicaciones de los chats demo no tienen archivo: sin mensajes que las
  // usen son basura. Las imágenes (fotos de artículos) no se tocan.
  await db
    .delete(schema.mediaAsset)
    .where(
      and(
        eq(schema.mediaAsset.organizationId, organizationId),
        eq(schema.mediaAsset.kind, "location")
      )
    );
}

/**
 * Sin `reset`, la demo rehace su catálogo borrando por SKU. Solo es suyo lo que
 * ella misma sembró antes (sus contactos siguen ahí y el nombre coincide): un
 * artículo real con el mismo SKU frena la carga antes de escribir nada.
 */
async function exigirSkusSinArticulosReales(db: Db, organizationId: string, demo: Demo): Promise<void> {
  const articulos = demo.inventario ?? [];
  if (!articulos.length) return;
  const coinciden = await db
    .select({ sku: schema.inventoryItem.sku, name: schema.inventoryItem.name })
    .from(schema.inventoryItem)
    .where(and(
      eq(schema.inventoryItem.organizationId, organizationId),
      inArray(schema.inventoryItem.sku, articulos.map((a) => a.sku)),
    ));
  if (!coinciden.length) return;
  const [previa] = await db
    .select({ id: schema.contact.id })
    .from(schema.contact)
    .where(and(
      eq(schema.contact.organizationId, organizationId),
      inArray(schema.contact.phone, demo.contactos.map((c) => c.phone)),
    ))
    .limit(1);
  const nombres = new Map(articulos.map((a) => [a.sku, a.name]));
  const reales = coinciden.filter((i) => !previa || nombres.get(i.sku) !== i.name);
  if (reales.length) {
    throw new Error(
      `Hay artículos que no son de la demo con SKU ${reales.map((i) => i.sku).join(", ")}: no se borran. Cambia esos SKU o usa --reset si quieres borrar todos los datos.`
    );
  }
}

/**
 * Sin `reset` la demo rehace el conocimiento y el Laboratorio enteros: si hay
 * entradas o casos que no son de ninguna demo, no se toca nada.
 */
async function exigirSinConocimientoReal(db: Db, organizationId: string): Promise<void> {
  const demos = Object.values(DEMOS);
  const texto = (e: { question?: string | null; content?: string | null }) => `${e.question ?? ""}|${e.content ?? ""}`;
  const deDemo = new Set(demos.flatMap((d) => d.kb.map(texto)));
  const personas = new Set(demos.flatMap((d) => d.casos.map((c) => c.persona)));
  const kb = await db
    .select({ question: schema.kbEntry.question, content: schema.kbEntry.content })
    .from(schema.kbEntry)
    .where(eq(schema.kbEntry.organizationId, organizationId));
  const casos = await db
    .select({ persona: schema.agentTestCase.persona })
    .from(schema.agentTestCase)
    .where(eq(schema.agentTestCase.organizationId, organizationId));
  if (kb.some((e) => !deDemo.has(texto(e))) || casos.some((c) => !personas.has(c.persona))) {
    throw new Error(
      "Hay conocimiento o casos del Laboratorio que no son de la demo: no se borran. Usa --reset solo si quieres borrar todos los datos."
    );
  }
}

export async function seedDemo(
  db: Db,
  organizationId: string,
  demo: Demo = DEMOS.ferreteria,
  opts: { reset?: boolean } = {}
): Promise<{
  contacts: number;
  kbEntries: number;
  cliente: DemoClave;
  articulos: number;
  pedidos: number;
  categorias: number;
}> {
  const demoPhones = demo.contactos.map((c) => c.phone);

  if (!opts.reset) {
    await exigirSkusSinArticulosReales(db, organizationId, demo);
    await exigirSinConocimientoReal(db, organizationId);
  }

  if (opts.reset) {
    await resetDomain(db, organizationId);
  } else {
    // Idempotencia suave: limpiar solo los contactos de ESTE demo.
    const prevContacts = await db
      .select({ id: schema.contact.id })
      .from(schema.contact)
      .where(and(eq(schema.contact.organizationId, organizationId), inArray(schema.contact.phone, demoPhones)));
    const prevIds = prevContacts.map((c) => c.id);
    if (prevIds.length > 0) {
      // Los pedidos de la demo cuelgan de estos contactos. Sus movimientos
      // referencian el pedido con `restrict`: se borran antes que él, y el
      // pedido antes que el contacto.
      const prevOrders = await db
        .select({ id: schema.customerOrder.id })
        .from(schema.customerOrder)
        .where(
          and(
            eq(schema.customerOrder.organizationId, organizationId),
            inArray(schema.customerOrder.contactId, prevIds)
          )
        );
      const orderIds = prevOrders.map((o) => o.id);
      if (orderIds.length > 0) {
        await db
          .delete(schema.inventoryMovement)
          .where(
            and(
              eq(schema.inventoryMovement.organizationId, organizationId),
              inArray(schema.inventoryMovement.orderId, orderIds)
            )
          );
        await db
          .delete(schema.customerOrder)
          .where(
            and(
              eq(schema.customerOrder.organizationId, organizationId),
              inArray(schema.customerOrder.id, orderIds)
            )
          );
      }
      const prevConvs = await db
        .select({ id: schema.conversation.id })
        .from(schema.conversation)
        .where(and(eq(schema.conversation.organizationId, organizationId), inArray(schema.conversation.contactId, prevIds)));
      const convIds = prevConvs.map((c) => c.id);
      if (convIds.length > 0) {
        const conUbicacion = await db
          .select({ id: schema.message.mediaAssetId })
          .from(schema.message)
          .where(
            and(
              eq(schema.message.organizationId, organizationId),
              inArray(schema.message.conversationId, convIds),
              eq(schema.message.type, "location")
            )
          );
        await db
          .delete(schema.message)
          .where(and(eq(schema.message.organizationId, organizationId), inArray(schema.message.conversationId, convIds)));
        const ubicaciones = conUbicacion.flatMap((m) => (m.id ? [m.id] : []));
        if (ubicaciones.length > 0) {
          await db.delete(schema.mediaAsset).where(and(eq(schema.mediaAsset.organizationId, organizationId), inArray(schema.mediaAsset.id, ubicaciones)));
        }
        await db
          .delete(schema.conversation)
          .where(and(eq(schema.conversation.organizationId, organizationId), inArray(schema.conversation.id, convIds)));
      }
      await db.delete(schema.lead).where(and(eq(schema.lead.organizationId, organizationId), inArray(schema.lead.contactId, prevIds)));
      await db.delete(schema.contact).where(and(eq(schema.contact.organizationId, organizationId), inArray(schema.contact.id, prevIds)));
    }
    // El catálogo demo es del seed: se rehace para que la existencia vuelva a
    // su valor inicial. Si un pedido ajeno usa un SKU demo, se falla con un
    // mensaje claro en vez de borrar datos que no son de la demo.
    const demoSkus = (demo.inventario ?? []).map((a) => a.sku);
    if (demoSkus.length > 0) {
      const prevItems = await db
        .select({ id: schema.inventoryItem.id })
        .from(schema.inventoryItem)
        .where(
          and(
            eq(schema.inventoryItem.organizationId, organizationId),
            inArray(schema.inventoryItem.sku, demoSkus)
          )
        );
      const itemIds = prevItems.map((i) => i.id);
      if (itemIds.length > 0) {
        const usadas = await db
          .select({ id: schema.customerOrderLine.id })
          .from(schema.customerOrderLine)
          .where(
            and(
              eq(schema.customerOrderLine.organizationId, organizationId),
              inArray(schema.customerOrderLine.inventoryItemId, itemIds)
            )
          )
          .limit(1);
        if (usadas.length > 0) {
          throw new Error(
            "El catálogo demo lo usa un pedido que no es de la demo: corre `pnpm seed --cliente ferreteria --reset` (--reset) en vez de --force."
          );
        }
        await db
          .delete(schema.inventoryMovement)
          .where(
            and(
              eq(schema.inventoryMovement.organizationId, organizationId),
              inArray(schema.inventoryMovement.inventoryItemId, itemIds)
            )
          );
        await db
          .delete(schema.inventoryItem)
          .where(
            and(
              eq(schema.inventoryItem.organizationId, organizationId),
              inArray(schema.inventoryItem.id, itemIds)
            )
          );
      }
    }
    await db.delete(schema.kbEntry).where(eq(schema.kbEntry.organizationId, organizationId));
    await db
      .delete(schema.agentTestCase)
      .where(eq(schema.agentTestCase.organizationId, organizationId));
    await db
      .delete(schema.agentTestRun)
      .where(eq(schema.agentTestRun.organizationId, organizationId));
  }

  const stages = await db
    .select()
    .from(schema.pipelineStage)
    .where(eq(schema.pipelineStage.organizationId, organizationId));
  const stageByName = new Map(stages.map((s) => [s.name, s.id]));
  const fallbackStage = stages[0]?.id;
  if (!fallbackStage) throw new Error("La organización no tiene etapas");

  const now = Date.now();
  let position = 0;
  const miembrosDemo = await db
    .select({ userId: schema.member.userId, role: schema.member.role })
    .from(schema.member)
    .where(eq(schema.member.organizationId, organizationId));
  // Autor de las notas internas y dueño de los chats fijados.
  const autorId = (miembrosDemo.find((m) => m.role === "owner") ?? miembrosDemo[0])?.userId;
  const porTelefono = new Map<string, { contactId: string; conversationId: string }>();
  for (const contacto of demo.contactos) {
    const contactId = newId("contact");
    await db.insert(schema.contact).values({
      id: contactId,
      organizationId,
      phone: contacto.phone,
      waIdentity: contacto.phone,
      name: contacto.name,
      notes: contacto.notes ?? null,
    });

    const lastInbound = contacto.thread
      .filter((t) => t.dir === "in")
      .reduce((min, t) => Math.min(min, t.hoursAgo), Infinity);
    const lastMessage = contacto.thread.reduce(
      (min, t) => Math.min(min, t.hoursAgo),
      Infinity
    );
    // Última salida de una PERSONA (operador o app del teléfono): la IA y las
    // plantillas no cuentan (`last_team_out_at`, 076).
    const lastTeamOut = contacto.thread
      .filter((t) => t.dir === "out" && !t.ai && t.origin !== "template")
      .reduce((min, t) => Math.min(min, t.hoursAgo), Infinity);
    const estado = contacto.estado ?? {};
    const traspaso = estado.handoff;
    const enPausa = traspaso !== undefined || estado.pausaHoras !== undefined;

    const conversationId = newId("conversation");
    await db.insert(schema.conversation).values({
      id: conversationId,
      organizationId,
      contactId,
      aiEnabled: !enPausa,
      handoffAt: traspaso ? new Date(now - traspaso.hoursAgo * HOURS) : null,
      handoffReason: traspaso?.reason ?? null,
      aiPausedUntil:
        estado.pausaHoras !== undefined ? new Date(now + estado.pausaHoras * HOURS) : null,
      lastInboundAt: new Date(now - lastInbound * HOURS),
      lastMessageAt: new Date(now - lastMessage * HOURS),
      lastTeamOutAt: Number.isFinite(lastTeamOut) ? new Date(now - lastTeamOut * HOURS) : null,
      unreadCount:
        estado.sinLeer ?? (contacto.thread[contacto.thread.length - 1]?.dir === "in" ? 1 : 0),
    });
    porTelefono.set(contacto.phone, { contactId, conversationId });

    // wamid estable por hilo y posición: las citas apuntan a él.
    const wamidDe = (indice: number) => `wamid.demo.${contacto.phone}.${indice}`;
    for (const [indice, msg] of contacto.thread.entries()) {
      const at = new Date(now - msg.hoursAgo * HOURS);
      let mediaAssetId: string | null = null;
      if (msg.ubicacion) {
        mediaAssetId = newId("mediaAsset");
        await db.insert(schema.mediaAsset).values({
          id: mediaAssetId,
          organizationId,
          kind: "location",
          caption: msg.text,
          payload: msg.ubicacion,
          fetchStatus: "available",
          createdAt: at,
          updatedAt: at,
        });
      }
      if (msg.responde !== undefined && (msg.responde < 0 || msg.responde >= indice)) {
        throw new Error(`Chat demo ${contacto.phone}: la cita del mensaje ${indice} no apunta a uno anterior`);
      }
      await db.insert(schema.message).values({
        id: newId("message"),
        organizationId,
        conversationId,
        waMessageId: wamidDe(indice),
        direction: msg.dir,
        type: msg.ubicacion ? "location" : "text",
        text: msg.text,
        status: msg.dir === "in" ? "delivered" : "read",
        aiGenerated: msg.ai ?? false,
        origin: msg.ai ? "ai" : (msg.origin ?? "operator"),
        mediaAssetId,
        replyToWaMessageId: msg.responde !== undefined ? wamidDe(msg.responde) : null,
        waTimestamp: at,
        createdAt: at,
      });
    }

    await db.insert(schema.lead).values({
      id: newId("lead"),
      organizationId,
      contactId,
      stageId: stageByName.get(contacto.stage) ?? fallbackStage,
      position: position++,
      lastActivityAt: new Date(now - lastMessage * HOURS),
      amountCents: contacto.amountMinor ?? null,
      currency: contacto.amountMinor !== undefined ? (demo.org?.branding?.currency ?? DEFAULT_CURRENCY) : null,
      priority: contacto.priority ?? null,
      priorityUpdatedAt: contacto.priority ? new Date(now - lastMessage * HOURS) : null,
    });

    for (const nota of contacto.notas ?? []) {
      await db.insert(schema.conversationNote).values({
        id: newId("conversationNote"),
        organizationId,
        conversationId,
        authorUserId: autorId ?? null,
        texto: nota.texto,
        createdAt: new Date(now - nota.hoursAgo * HOURS),
      });
    }
    if (contacto.fijado && autorId) {
      await db.insert(schema.conversationPin).values({
        id: newId("conversationPin"),
        organizationId,
        userId: autorId,
        conversationId,
      });
    }
  }

  for (const entry of demo.kb) {
    await db.insert(schema.kbEntry).values({
      id: newId("kbEntry"),
      organizationId,
      kind: entry.kind,
      question: entry.question ?? null,
      answer: entry.answer ?? null,
      content: entry.content ?? null,
    });
  }

  await db
    .update(schema.agentProfile)
    .set({
      name: demo.perfil.name,
      tone: demo.perfil.tone,
      instructions: demo.perfil.instructions,
      escalationRules: demo.perfil.escalationRules,
      greeting: demo.perfil.greeting,
      tools: demo.perfil.tools,
      updatedAt: new Date(),
    })
    .where(eq(schema.agentProfile.organizationId, organizationId));

  if (demo.org?.branding) {
    await applyBranding(db, organizationId, demo.org.branding);
  }

  // Catálogo, movimientos y pedidos de los chats, después de la marca: el
  // pedido usa la moneda vigente de la organización.
  const comercio = await seedComercio(db, organizationId, demo, porTelefono, now);

  const runId = newId("testRun");
  await db.insert(schema.agentTestRun).values({
    id: runId,
    organizationId,
    status: "done",
    score: demo.score,
    startedAt: new Date(now - 24 * HOURS),
    finishedAt: new Date(now - 24 * HOURS + 3 * 60 * 1000),
  });
  for (const c of demo.casos) {
    await db.insert(schema.agentTestCase).values({
      id: newId("testCase"),
      organizationId,
      runId,
      persona: c.persona,
      status: "done",
      veredicto: c.veredicto,
      hallazgos: c.hallazgos,
      transcript: c.transcript,
    });
  }

  if (demo.quickReplies.length > 0) {
    await db
      .insert(schema.quickReply)
      .values(
        demo.quickReplies.map((r) => ({
          id: newId("quickReply"),
          organizationId,
          ...r,
        }))
      )
      .onConflictDoNothing({
        target: [schema.quickReply.organizationId, schema.quickReply.atajo],
      });
  }

  return {
    contacts: demo.contactos.length,
    kbEntries: demo.kb.length,
    cliente: demo.clave,
    articulos: comercio.articulos,
    pedidos: comercio.pedidos,
    categorias: (demo.categorias ?? []).length,
  };
}

/**
 * Siembra catálogo demo, existencia inicial, ajustes manuales y los pedidos que
 * cuelgan de los chats de la demo. Reproduce en pequeño lo que hace
 * `src/server/orders/service.ts`
 * pero sobre el `db` recibido: el CLI del seed no carga todo el entorno que
 * `getDb()` necesita. Las reglas que se copian (snapshot al confirmar,
 * movimiento por línea, llave de idempotencia por ciclo) están fijadas por las
 * pruebas del servicio; si cambian, el seed debe cambiar con ellas.
 */
async function seedComercio(
  db: Db,
  organizationId: string,
  demo: Demo,
  contactos: Map<string, { contactId: string; conversationId: string }>,
  now: number
): Promise<{ articulos: number; pedidos: number }> {
  const articulos = demo.inventario ?? [];
  const pedidos = demo.pedidos ?? [];
  const ajustes = demo.ajustes ?? [];
  if (articulos.length === 0 && pedidos.length === 0 && ajustes.length === 0) {
    return { articulos: 0, pedidos: 0 };
  }

  const miembros = await db
    .select({ userId: schema.member.userId, role: schema.member.role })
    .from(schema.member)
    .where(eq(schema.member.organizationId, organizationId));
  const actorUserId = (miembros.find((m) => m.role === "owner") ?? miembros[0])?.userId;
  if ((pedidos.length > 0 || ajustes.length > 0) && !actorUserId) {
    throw new Error("La organización no tiene miembros: no se pueden sembrar pedidos ni ajustes");
  }

  // El alta queda 180 días atrás para que los ajustes manuales (120, 100, 45,
  // 40 y 20 días atrás) caigan después de ella y sus saldos sean cronológicos.
  const alta = new Date(now - 180 * 24 * HOURS);
  // 081 — Categorías: se reusa la que ya exista con el mismo nombre (re-ejecutable
  // sin --reset) y se le fija su posición e ícono; las demás se crean.
  const categoriaPorNombre = new Map<string, string>();
  for (const [posicion, categoria] of (demo.categorias ?? []).entries()) {
    const nameKey = normalizarNombreCategoria(categoria.name);
    if (!esClaveIcono(categoria.icon)) {
      throw new Error(`Categoría demo ${categoria.name}: ícono desconocido (${categoria.icon})`);
    }
    const [existente] = await db
      .select({ id: schema.inventoryCategory.id })
      .from(schema.inventoryCategory)
      .where(
        and(
          eq(schema.inventoryCategory.organizationId, organizationId),
          eq(schema.inventoryCategory.nameKey, nameKey)
        )
      )
      .limit(1);
    if (existente) {
      await db
        .update(schema.inventoryCategory)
        .set({ name: categoria.name, position: posicion, icon: categoria.icon, active: true, updatedAt: alta })
        .where(eq(schema.inventoryCategory.id, existente.id));
      categoriaPorNombre.set(categoria.name, existente.id);
      continue;
    }
    const id = newId("inventoryCategory");
    await db.insert(schema.inventoryCategory).values({
      id,
      organizationId,
      name: categoria.name,
      nameKey,
      position: posicion,
      icon: categoria.icon,
      createdAt: alta,
      updatedAt: alta,
    });
    categoriaPorNombre.set(categoria.name, id);
  }

  const inventario = new Map<string, ArticuloSembrado>();
  for (const articulo of articulos) {
    const id = newId("inventoryItem");
    if (articulo.categoria && !categoriaPorNombre.has(articulo.categoria)) {
      throw new Error(`Artículo demo ${articulo.sku}: la categoría ${articulo.categoria} no existe`);
    }
    if (articulo.icon !== undefined && !esClaveIcono(articulo.icon)) {
      throw new Error(`Artículo demo ${articulo.sku}: ícono desconocido (${articulo.icon})`);
    }
    if (articulo.bg !== undefined && !esFondoArticulo(articulo.bg)) {
      throw new Error(`Artículo demo ${articulo.sku}: fondo inválido (${articulo.bg})`);
    }
    await db.insert(schema.inventoryItem).values({
      id,
      organizationId,
      sku: articulo.sku,
      name: articulo.name,
      unit: articulo.unit,
      priceMinor: articulo.priceMinor,
      taxRateBps: articulo.taxRateBps,
      stock: articulo.stock,
      minimumStock: articulo.minimumStock,
      categoryId: articulo.categoria ? (categoriaPorNombre.get(articulo.categoria) ?? null) : null,
      icon: articulo.icon ?? null,
      imageFit: articulo.fit ?? AJUSTE_IMAGEN_POR_DEFECTO,
      imageBg: articulo.bg ?? FONDO_POR_DEFECTO,
      createdAt: alta,
      updatedAt: alta,
    });
    if (articulo.stock > 0) {
      await db.insert(schema.inventoryMovement).values({
        id: newId("inventoryMovement"),
        organizationId,
        inventoryItemId: id,
        kind: "ajuste",
        quantityDelta: articulo.stock,
        stockAfter: articulo.stock,
        reason: "Existencia inicial",
        idempotencyKey: `initial:${id}`,
        actorUserId: null,
        createdAt: alta,
      });
    }
    inventario.set(articulo.sku, { ...articulo, id, stockActual: articulo.stock });
  }

  // Ajustes manuales, del más viejo al más nuevo: cada uno actualiza la
  // existencia del artículo y deja su renglón en el libro con el saldo
  // resultante. La llave de idempotencia es estable por demo.
  const ajustesOrdenados = [...ajustes].sort((a, b) => b.daysAgo - a.daysAgo);
  const indicePorSku = new Map<string, number>();
  for (const ajuste of ajustesOrdenados) {
    const articulo = inventario.get(ajuste.sku);
    if (!articulo) {
      throw new Error(`Ajuste demo: no existe el SKU ${ajuste.sku}`);
    }
    if (!Number.isInteger(ajuste.delta) || ajuste.delta === 0) {
      throw new Error(`Ajuste demo ${ajuste.sku}: el delta debe ser un entero distinto de 0`);
    }
    if (!Number.isInteger(ajuste.daysAgo) || ajuste.daysAgo <= 0) {
      throw new Error(`Ajuste demo ${ajuste.sku}: daysAgo debe ser un entero positivo`);
    }
    const siguiente = articulo.stockActual + ajuste.delta;
    if (siguiente < 0) {
      throw new Error(
        `Ajuste demo ${ajuste.sku}: la existencia quedaría negativa (${siguiente})`
      );
    }
    articulo.stockActual = siguiente;
    const indice = indicePorSku.get(ajuste.sku) ?? 0;
    indicePorSku.set(ajuste.sku, indice + 1);
    const at = new Date(now - ajuste.daysAgo * 24 * HOURS);
    await db.insert(schema.inventoryMovement).values({
      id: newId("inventoryMovement"),
      organizationId,
      inventoryItemId: articulo.id,
      kind: "ajuste",
      quantityDelta: ajuste.delta,
      stockAfter: articulo.stockActual,
      reason: ajuste.reason,
      idempotencyKey: `demo:${organizationId}:${ajuste.sku}:${indice}`,
      actorUserId: actorUserId!,
      createdAt: at,
    });
    await db
      .update(schema.inventoryItem)
      .set({ stock: articulo.stockActual, updatedAt: at })
      .where(
        and(
          eq(schema.inventoryItem.organizationId, organizationId),
          eq(schema.inventoryItem.id, articulo.id)
        )
      );
  }

  const currency = demo.org?.branding?.currency ?? DEFAULT_CURRENCY;
  const ordenados = [...pedidos].sort((a, b) => b.hoursAgo - a.hoursAgo);
  for (const pedido of ordenados) {
    const contacto = contactos.get(pedido.phone);
    if (!contacto) {
      throw new Error(`El pedido demo apunta a un contacto que no existe: ${pedido.phone}`);
    }
    await sembrarPedido(db, organizationId, contacto, inventario, pedido, currency, actorUserId!, now);
  }

  return { articulos: articulos.length, pedidos: pedidos.length };
}

type ArticuloSembrado = DemoArticulo & { id: string; stockActual: number };

async function sembrarPedido(
  db: Db,
  organizationId: string,
  contacto: { contactId: string; conversationId: string },
  inventario: Map<string, ArticuloSembrado>,
  pedido: DemoPedido,
  currency: string,
  actorUserId: string,
  now: number
): Promise<void> {
  const creado = new Date(now - pedido.hoursAgo * HOURS);
  const orderId = newOrderId();
  const lineas = pedido.lines.map((linea) => {
    const articulo = inventario.get(linea.sku);
    if (!articulo) {
      throw new Error(`Pedido demo ${pedido.phone}: no existe el SKU ${linea.sku}`);
    }
    if (!Number.isInteger(linea.quantity) || linea.quantity <= 0) {
      throw new Error(`Pedido demo ${pedido.phone}: cantidad inválida en ${linea.sku}`);
    }
    const base = articulo.priceMinor * linea.quantity;
    if (!Number.isSafeInteger(base)) {
      throw new Error(`Pedido demo ${pedido.phone}: el renglón ${linea.sku} se desborda`);
    }
    return { articulo, quantity: linea.quantity, base, impuesto: ivaDe(base, articulo.taxRateBps) };
  });

  const confirmado = pedido.status !== "borrador";
  const subtotalMinor = confirmado ? lineas.reduce((suma, l) => suma + l.base, 0) : 0;
  const taxMinor = confirmado ? lineas.reduce((suma, l) => suma + l.impuesto, 0) : 0;
  const totalMinor = subtotalMinor + taxMinor;

  await db.insert(schema.customerOrder).values({
    id: orderId,
    organizationId,
    contactId: contacto.contactId,
    conversationId: contacto.conversationId,
    status: "borrador",
    deliveryAddress: pedido.deliveryAddress ?? null,
    currency,
    subtotalMinor: 0,
    taxMinor: 0,
    totalMinor: 0,
    createdAt: creado,
    updatedAt: creado,
  });
  await db.insert(schema.customerOrderLine).values(
    lineas.map((linea) => ({
      id: newId("orderLine"),
      organizationId,
      orderId,
      inventoryItemId: linea.articulo.id,
      quantity: linea.quantity,
      sku: linea.articulo.sku,
      name: linea.articulo.name,
      unit: linea.articulo.unit,
      unitPriceMinor: linea.articulo.priceMinor,
      taxRateBps: linea.articulo.taxRateBps,
      // En borrador el renglón no congela nada; el servicio guarda ceros.
      lineSubtotalMinor: confirmado ? linea.base : 0,
      lineTaxMinor: confirmado ? linea.impuesto : 0,
    }))
  );

  const evento = (fromStatus: EstadoPedido | null, toStatus: EstadoPedido, at: Date) =>
    db.insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"),
      organizationId,
      orderId,
      fromStatus,
      toStatus,
      actorUserId,
      occurredAt: at,
    });
  const mover = (status: EstadoPedido, at: Date) =>
    db
      .update(schema.customerOrder)
      .set({ status, updatedAt: at })
      .where(
        and(
          eq(schema.customerOrder.organizationId, organizationId),
          eq(schema.customerOrder.id, orderId)
        )
      );
  const movimiento = async (
    articulo: ArticuloSembrado,
    delta: number,
    kind: "confirmacion" | "cancelacion",
    at: Date
  ) => {
    await db.insert(schema.inventoryMovement).values({
      id: newId("inventoryMovement"),
      organizationId,
      inventoryItemId: articulo.id,
      orderId,
      kind,
      quantityDelta: delta,
      stockAfter: articulo.stockActual,
      reason: kind === "confirmacion" ? `Pedido ${orderId}` : `Cancelación ${orderId}`,
      idempotencyKey: claveDeCiclo(
        `order:${orderId}:${kind === "confirmacion" ? "confirm" : "cancel"}:${articulo.id}`,
        0
      ),
      actorUserId,
      createdAt: at,
    });
    // El servicio real descuenta con un UPDATE condicional; el seed refleja
    // el mismo saldo en el artículo para que el catálogo y el libro cuadren.
    await db
      .update(schema.inventoryItem)
      .set({ stock: articulo.stockActual, updatedAt: at })
      .where(
        and(
          eq(schema.inventoryItem.organizationId, organizationId),
          eq(schema.inventoryItem.id, articulo.id)
        )
      );
  };

  await evento(null, "borrador", creado);
  if (!confirmado) return;

  const confirmadoEn = new Date(creado.getTime() + 5 * 60 * 1000);
  for (const linea of lineas) {
    linea.articulo.stockActual -= linea.quantity;
    if (linea.articulo.stockActual < 0) {
      throw new Error(
        `Pedido demo ${pedido.phone}: sin existencia de ${linea.articulo.sku} (${linea.articulo.stockActual})`
      );
    }
    await movimiento(linea.articulo, -linea.quantity, "confirmacion", confirmadoEn);
  }
  await db
    .update(schema.customerOrder)
    .set({
      status: "confirmado",
      subtotalMinor,
      taxMinor,
      totalMinor,
      confirmedAt: confirmadoEn,
      updatedAt: confirmadoEn,
    })
    .where(
      and(
        eq(schema.customerOrder.organizationId, organizationId),
        eq(schema.customerOrder.id, orderId)
      )
    );
  await evento("borrador", "confirmado", confirmadoEn);
  if (pedido.status === "confirmado") return;

  const preparandoEn = new Date(confirmadoEn.getTime() + 60 * 60 * 1000);
  await mover("preparando", preparandoEn);
  await evento("confirmado", "preparando", preparandoEn);
  if (pedido.status === "preparando") return;

  if (pedido.status === "entregado") {
    const entregadoEn = new Date(preparandoEn.getTime() + 2 * 60 * 60 * 1000);
    await mover("entregado", entregadoEn);
    await evento("preparando", "entregado", entregadoEn);
    return;
  }

  // cancelado: cancelar después de preparar repone la existencia una sola vez.
  const canceladoEn = new Date(preparandoEn.getTime() + 30 * 60 * 1000);
  for (const linea of lineas) {
    linea.articulo.stockActual += linea.quantity;
    await movimiento(linea.articulo, linea.quantity, "cancelacion", canceladoEn);
  }
  await mover("cancelado", canceladoEn);
  await evento("preparando", "cancelado", canceladoEn);
}

/**
 * Fija la moneda de la demo sin pisar lo que ya configuró el dueño (nombre de
 * la marca e icono). `organization.metadata` es el JSON de Better Auth, así que
 * se lee y se reescribe entero, como hace `saveBranding`.
 */
async function applyBranding(
  db: Db,
  organizationId: string,
  branding: Branding
): Promise<void> {
  const rows = await db
    .select({ metadata: schema.organization.metadata })
    .from(schema.organization)
    .where(eq(schema.organization.id, organizationId))
    .limit(1);
  let meta: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(rows[0]?.metadata ?? "null") as unknown;
    if (typeof parsed === "object" && parsed !== null) {
      meta = parsed as Record<string, unknown>;
    }
  } catch {
    meta = {};
  }
  const prev = (meta.branding ?? {}) as Partial<Branding>;
  meta.branding = normalizeBranding({ ...prev, currency: branding.currency });
  await db
    .update(schema.organization)
    .set({ metadata: JSON.stringify(meta) })
    .where(eq(schema.organization.id, organizationId));
}

/** true si la organización aún no tiene datos de dominio (para el botón). */
export async function isDomainEmpty(
  db: Db,
  organizationId: string
): Promise<boolean> {
  const rows = await db
    .select({ id: schema.contact.id })
    .from(schema.contact)
    .where(eq(schema.contact.organizationId, organizationId))
    .limit(1);
  return rows.length === 0;
}
