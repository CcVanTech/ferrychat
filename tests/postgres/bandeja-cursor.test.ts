import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { estaEsperando } from "@/lib/esperando";
import { matchesQuery } from "@/lib/search";
import { porVencer } from "@/lib/filtros-bandeja";
import {
  crearCursorConversacionLista,
  crearCursorMensaje,
  leerCursorConversacion,
  leerCursorMensaje,
  type ParametrosConversaciones,
} from "@/lib/paginacion-bandeja";
import { GET as mensajesGET } from "@/server/http/conversation-messages";
import { GET as conversacionesGET } from "@/server/http/conversations";
import { GET as resumenGET } from "@/server/http/conversation-resumen";
import {
  listConversations,
  listConversationsPagina,
  listMessages,
  listMessagesPagina,
  type PaginaMensajes,
} from "@/server/inbox/queries";
import { resumenConversaciones } from "@/server/inbox/resumen";
import { usarPostgresDePedidos } from "./fixture-pedidos";

/**
 * 113 — Paginación por cursor de la Bandeja contra un Postgres aislado con
 * migraciones aplicadas: microsegundos y empates, alrededor, aislamiento por
 * organización, fijados, filtros de la Bandeja y equivalencia del resumen.
 */

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedException: class UnauthorizedException extends Error {},
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, usuario } = usarPostgresDePedidos();

const ctxDe = (id: string) => ({ params: Promise.resolve({ id }) });
const sesionUI = (org: string, userId: string) =>
  ({ organizationId: org, userId, role: "owner" }) as never;
const sesionV1 = (org: string) =>
  ({ organizationId: org, userId: "llave", role: "owner", capabilities: ["read"] }) as never;

async function crearContacto(
  orgId: string,
  datos: { name: string; phone?: string | null; waIdentity?: string }
) {
  const id = newId("contact");
  await db()
    .insert(schema.contact)
    .values({
      id,
      organizationId: orgId,
      name: datos.name,
      phone: datos.phone ?? null,
      waIdentity: datos.waIdentity ?? id,
    });
  return id;
}

type ExtraConversacion = Partial<typeof schema.conversation.$inferInsert>;

async function crearConversacion(
  orgId: string,
  contactId: string,
  extra: ExtraConversacion = {}
) {
  const id = extra.id ?? newId("conversation");
  await db()
    .insert(schema.conversation)
    .values({
      id,
      organizationId: orgId,
      contactId,
      channel: "whatsapp",
      ...extra,
    });
  return id;
}

async function crearMensaje(
  orgId: string,
  conversationId: string,
  datos: Partial<typeof schema.message.$inferInsert> & { createdAt?: Date } = {}
) {
  const id = datos.id ?? newId("message");
  await db()
    .insert(schema.message)
    .values({
      id,
      organizationId: orgId,
      conversationId,
      direction: datos.direction ?? "in",
      type: "text",
      text: datos.text ?? "hola",
      status: datos.status ?? "delivered",
      aiGenerated: datos.aiGenerated ?? false,
      createdAt: datos.createdAt ?? new Date(),
    });
  return id;
}

let orgA: string;
let orgB: string;
let userA: string;
let userB: string;

beforeEach(async () => {
  orgA = await organizacion();
  orgB = await organizacion();
  userA = await usuario();
  userB = await usuario();
});

describe("113 — mensajes por cursor", () => {
  it("recorre con empates y microsegundos sin saltos ni repetidos; alrededor y aislamiento", async () => {
    const contactoA = await crearContacto(orgA, { name: "Cliente A" });
    const contactoB = await crearContacto(orgA, { name: "Cliente B" });
    const contactoOtro = await crearContacto(orgB, { name: "Cliente Otro" });
    const convA = await crearConversacion(orgA, contactoA);
    const convB = await crearConversacion(orgA, contactoB);
    const convOtro = await crearConversacion(orgB, contactoOtro);

    const base = Date.parse("2026-03-01T10:00:00.000Z");
    const filas = Array.from({ length: 134 }, (_, i) => ({
      id: `msg_base_${String(i).padStart(3, "0")}`,
      organizationId: orgA,
      conversationId: convA,
      direction: "in" as const,
      type: "text",
      text: `mensaje ${i}`,
      status: "delivered" as const,
      aiGenerated: false,
      origin: "operator" as const,
      createdAt: new Date(base + i * 1000),
    }));
    await db().insert(schema.message).values(filas);
    // Tres mensajes con microsegundos: dos en el MISMO instante y uno 1 µs
    // después. Un cursor que pierda microsegundos los salta o los repite.
    await db().execute(sql`
      insert into message
        (id, organization_id, conversation_id, direction, type, text, status, ai_generated, origin, created_at)
      values
        ('msg_micro_a', ${orgA}, ${convA}, 'in', 'text', 'micro a', 'delivered', false, 'operator', ${"2026-03-01T10:00:05.123456Z"}::timestamp),
        ('msg_micro_b', ${orgA}, ${convA}, 'in', 'text', 'micro b', 'delivered', false, 'operator', ${"2026-03-01T10:00:05.123456Z"}::timestamp),
        ('msg_micro_c', ${orgA}, ${convA}, 'in', 'text', 'micro c', 'delivered', false, 'operator', ${"2026-03-01T10:00:05.123457Z"}::timestamp)
    `);
    await crearMensaje(orgA, convB, { text: "de otra conversación" });
    await crearMensaje(orgB, convOtro, { text: "de otra organización" });

    const esperado = (
      await db().execute(
        sql`select id from message where organization_id = ${orgA} and conversation_id = ${convA} order by created_at asc, id asc`
      )
    ) as Array<{ id: string }>;
    const esperadosIds = esperado.map((f) => f.id);
    expect(esperadosIds).toHaveLength(137);
    expect(esperadosIds.indexOf("msg_micro_a")).toBeLessThan(esperadosIds.indexOf("msg_micro_b"));
    expect(esperadosIds.indexOf("msg_micro_b")).toBeLessThan(esperadosIds.indexOf("msg_micro_c"));

    // Última página hacia atrás, recorriendo todo con `limit=10` y `antes`.
    const paginas: PaginaMensajes[] = [];
    let pagina = await listMessagesPagina(orgA, convA, { limit: 10 });
    expect(pagina).not.toBeNull();
    paginas.push(pagina!);
    expect(pagina!.filas).toHaveLength(10);
    expect(pagina!.hayAnteriores).toBe(true);
    expect(pagina!.cursorAnterior).toBeTruthy();
    expect(pagina!.hayPosteriores).toBe(false);
    expect(pagina!.cursorSiguiente).toBeNull();
    while (pagina!.hayAnteriores) {
      const cursor = leerCursorMensaje(pagina!.cursorAnterior!);
      expect(cursor).not.toBeNull();
      pagina = await listMessagesPagina(orgA, convA, { limit: 10, antes: cursor! });
      expect(pagina).not.toBeNull();
      paginas.push(pagina!);
      expect(pagina!.hayPosteriores).toBe(true);
      expect(pagina!.cursorSiguiente).toBeTruthy();
    }
    const recorridos = [
      ...paginas.slice(1).reverse().flatMap((p) => p.filas.map((f) => f.message.id)),
      ...paginas[0]!.filas.map((f) => f.message.id),
    ];
    expect(recorridos).toEqual(esperadosIds);
    expect(new Set(recorridos).size).toBe(recorridos.length);

    // La página previa trae exactamente el tramo anterior, sin repetir.
    const ultima = paginas[0]!;
    const previa = await listMessagesPagina(orgA, convA, {
      limit: 10,
      antes: leerCursorMensaje(ultima.cursorAnterior!)!,
    });
    expect(previa!.filas.map((f) => f.message.id)).toEqual(esperadosIds.slice(117, 127));
    expect(ultima.filas.map((f) => f.message.id)).toEqual(esperadosIds.slice(127));

    // `alrededor` con limite 1 en el empate: anteriores y siguientes salen de
    // la clave (created_at, id) exacta.
    const soloB = await listMessagesPagina(orgA, convA, {
      limit: 1,
      alrededor: "msg_micro_b",
    });
    expect(soloB!.filas.map((f) => f.message.id)).toEqual(["msg_micro_b"]);
    expect(soloB!.hayAnteriores).toBe(true);
    expect(soloB!.hayPosteriores).toBe(true);
    const anteriorB = await listMessagesPagina(orgA, convA, {
      limit: 1,
      antes: leerCursorMensaje(soloB!.cursorAnterior!)!,
    });
    expect(anteriorB!.filas.map((f) => f.message.id)).toEqual(["msg_micro_a"]);
    const siguienteB = await listMessagesPagina(orgA, convA, {
      limit: 1,
      despues: leerCursorMensaje(soloB!.cursorSiguiente!)!,
    });
    expect(siguienteB!.filas.map((f) => f.message.id)).toEqual(["msg_micro_c"]);

    // Ventana centrada con ambos lados y recorrido completo desde sus cursores.
    const indiceB = esperadosIds.indexOf("msg_micro_b");
    const alrededor = await listMessagesPagina(orgA, convA, {
      limit: 7,
      alrededor: "msg_micro_b",
    });
    expect(alrededor!.filas).toHaveLength(7);
    const idsAlrededor = alrededor!.filas.map((f) => f.message.id);
    expect(idsAlrededor).toContain("msg_micro_b");
    expect(idsAlrededor).toEqual(esperadosIds.slice(indiceB - 3, indiceB + 4));
    expect(alrededor!.hayAnteriores).toBe(true);
    expect(alrededor!.hayPosteriores).toBe(true);

    const anteriores: string[] = [];
    let cursorAntes = leerCursorMensaje(alrededor!.cursorAnterior!);
    let hayAntes = alrededor!.hayAnteriores;
    while (hayAntes && cursorAntes) {
      const p = await listMessagesPagina(orgA, convA, { limit: 7, antes: cursorAntes });
      anteriores.unshift(...p!.filas.map((f) => f.message.id));
      hayAntes = p!.hayAnteriores;
      cursorAntes = p!.cursorAnterior ? leerCursorMensaje(p!.cursorAnterior) : null;
    }
    const posteriores: string[] = [];
    let cursorDespues = leerCursorMensaje(alrededor!.cursorSiguiente!);
    let hayDespues = alrededor!.hayPosteriores;
    while (hayDespues && cursorDespues) {
      const p = await listMessagesPagina(orgA, convA, {
        limit: 7,
        despues: cursorDespues,
      });
      posteriores.push(...p!.filas.map((f) => f.message.id));
      hayDespues = p!.hayPosteriores;
      cursorDespues = p!.cursorSiguiente ? leerCursorMensaje(p!.cursorSiguiente) : null;
    }
    expect([...anteriores, ...idsAlrededor, ...posteriores]).toEqual(esperadosIds);

    // Aislado: id de otra conversación u organización no existe aquí.
    expect(
      await listMessagesPagina(orgA, convA, { limit: 5, alrededor: "msg_de_conv_b" })
    ).toBeNull();
    const idConvB = await db()
      .select({ id: schema.message.id })
      .from(schema.message)
      .where(eq(schema.message.conversationId, convB));
    expect(
      await listMessagesPagina(orgA, convA, { limit: 5, alrededor: idConvB[0]!.id })
    ).toBeNull();
    expect(
      await listMessagesPagina(orgB, convA, { limit: 5, alrededor: "msg_micro_b" })
    ).toBeNull();
    expect(
      await listMessagesPagina(orgA, convB, { limit: 5, alrededor: "msg_micro_b" })
    ).toBeNull();

    // La ruta conserva el legado (`{ messages }` y `since`) y la forma nueva.
    const legado = await mensajesGET(
      sesionUI(orgA, userA),
      new Request(`http://x/api/conversations/${convA}/messages`),
      ctxDe(convA)
    );
    expect(legado.status).toBe(200);
    const cuerpoLegado = await legado.json();
    expect(Object.keys(cuerpoLegado)).toEqual(["messages"]);
    expect(cuerpoLegado.messages).toHaveLength(137);
    const legadoLista = await listMessages(orgA, convA);
    expect(cuerpoLegado.messages.map((m: { id: string }) => m.id)).toEqual(
      legadoLista.map((r) => r.message.id)
    );
    const conSince = await mensajesGET(
      sesionUI(orgA, userA),
      new Request(
        `http://x/api/conversations/${convA}/messages?since=${encodeURIComponent(
          new Date(base + 131_500).toISOString()
        )}`
      ),
      ctxDe(convA)
    );
    expect((await conSince.json()).messages).toHaveLength(2); // las dos posteriores al since
    const paginado = await mensajesGET(
      sesionUI(orgA, userA),
      new Request(`http://x/api/conversations/${convA}/messages?limit=3`),
      ctxDe(convA)
    );
    const cuerpoPaginado = await paginado.json();
    expect(Object.keys(cuerpoPaginado).sort()).toEqual(
      ["cursorAnterior", "cursorSiguiente", "hayAnteriores", "hayPosteriores", "messages"].sort()
    );
    expect(cuerpoPaginado.messages.map((m: { id: string }) => m.id)).toEqual(
      esperadosIds.slice(-3)
    );
    expect(cuerpoPaginado.hayAnteriores).toBe(true);
    expect(cuerpoPaginado.cursorAnterior).toBeTruthy();
    expect(cuerpoPaginado.hayPosteriores).toBe(false);
    expect(cuerpoPaginado.cursorSiguiente).toBeNull();

    const parametrosMalos = await mensajesGET(
      sesionUI(orgA, userA),
      new Request(`http://x/api/conversations/${convA}/messages?limit=0`),
      ctxDe(convA)
    );
    expect(parametrosMalos.status).toBe(422);
    expect((await parametrosMalos.json()).error.code).toBe("parametros_invalidos");

    const cursorMalo = await mensajesGET(
      sesionUI(orgA, userA),
      new Request(`http://x/api/conversations/${convA}/messages?antes=basura`),
      ctxDe(convA)
    );
    expect(cursorMalo.status).toBe(422);
    expect((await cursorMalo.json()).error.code).toBe("cursor_invalido");

    const incompatible = await mensajesGET(
      sesionUI(orgA, userA),
      new Request(
        `http://x/api/conversations/${convA}/messages?alrededor=msg_micro_b&limit=7&antes=${crearCursorMensaje(
          "2026-03-01T10:00:05.123456Z",
          "msg_micro_a"
        )}`
      ),
      ctxDe(convA)
    );
    expect(incompatible.status).toBe(422);
    expect((await incompatible.json()).error.code).toBe("parametros_incompatibles");

    const ajeno = await mensajesGET(
      sesionUI(orgA, userA),
      new Request(
        `http://x/api/conversations/${convA}/messages?alrededor=${idConvB[0]!.id}`
      ),
      ctxDe(convA)
    );
    expect(ajeno.status).toBe(404);
    expect((await ajeno.json()).error.code).toBe("not_found");
  }, 30_000);
});

describe("113 — conversaciones por cursor", () => {
  const AHORA = new Date();

  async function sembrarEscenario() {
    const stages = ["Nuevo", "En seguimiento"];
    const stageIds = new Map<string, string>();
    for (const [pos, nombre] of stages.entries()) {
      const id = newId("stage");
      stageIds.set(nombre, id);
      await db().insert(schema.pipelineStage).values({
        id,
        organizationId: orgA,
        name: nombre,
        position: pos,
      });
    }

    type Sembrada = {
      id: string;
      pinnedAt: string | null;
      sortAt: Date;
      dto: { id: string; contact: { name: string; phone: string | null }; channel: string; stageName: string | null; unreadCount: number; anuncio: unknown; windowOpen: boolean; windowRemainingMs: number; espera: unknown };
    };
    const sembradas: Sembrada[] = [];

    const base = AHORA.getTime();
    for (let i = 0; i < 23; i++) {
      const nombre =
        i === 0 ? "José Pérez" : i === 5 ? "ANA LÓPEZ" : `Cliente ${String(i).padStart(2, "0")}`;
      const phone =
        i === 0 ? "+52 55 1234 5678" : i === 5 ? "525598765432" : i === 9 ? null : `5255000${String(i).padStart(4, "0")}`;
      const contactId = await crearContacto(orgA, { name: nombre, phone });
      if (i % 3 === 0) {
        const stageId = stageIds.get(i % 2 === 0 ? "Nuevo" : "En seguimiento")!;
        await db().insert(schema.lead).values({
          id: newId("lead"),
          organizationId: orgA,
          contactId,
          stageId,
        });
      }
      const channel = i % 4 === 0 ? "whatsapp" : i % 4 === 1 ? "instagram" : i % 4 === 2 ? "tiktok" : "whatsapp";
      const lastMessageAt =
        i < 21 ? new Date(base - Math.floor(i / 3) * 60_000) : null;
      const createdAt = new Date(base - (100 + i) * 60_000);
      const convId = await crearConversacion(orgA, contactId, {
        channel,
        lastMessageAt,
        createdAt,
        updatedAt: new Date(base - i * 60_000),
        unreadCount: i % 5 === 0 ? 3 : i % 4 === 0 ? 1 : 0,
      });
      if (i === 0 || i === 7) {
        await db().insert(schema.adAttribution).values({
          id: newId("adAttribution"),
          organizationId: orgA,
          contactId,
          conversationId: convId,
          sourceId: `src_${i}`,
          sourceType: i === 0 ? "post" : "ad",
          headline: i === 0 ? "Publicación" : "Anuncio",
          raw: {},
        });
      }
      if (i === 12) {
        await db()
          .update(schema.conversation)
          .set({ lastInboundAt: new Date(base - 23 * 3_600_000) })
          .where(eq(schema.conversation.id, convId));
      } else if (i === 8) {
        await db()
          .update(schema.conversation)
          .set({ lastInboundAt: new Date(base - 22.75 * 3_600_000) })
          .where(eq(schema.conversation.id, convId));
      } else if (i === 1) {
        await db()
          .update(schema.conversation)
          .set({ lastInboundAt: new Date(base - 5 * 24 * 3_600_000) })
          .where(eq(schema.conversation.id, convId));
      } else if (i === 6) {
        await db()
          .update(schema.conversation)
          .set({ lastInboundAt: new Date(base - 47 * 3_600_000) })
          .where(eq(schema.conversation.id, convId));
      }
      sembradas.push({
        id: convId,
        pinnedAt: null,
        sortAt: lastMessageAt ?? createdAt,
        dto: {
          id: convId,
          contact: { name: nombre, phone },
          channel,
          stageName: i % 3 === 0 ? (i % 2 === 0 ? "Nuevo" : "En seguimiento") : null,
          unreadCount: i % 5 === 0 ? 3 : i % 4 === 0 ? 1 : 0,
          anuncio: i === 0 || i === 7 ? {} : null,
          windowOpen: false,
          windowRemainingMs: 0,
          espera: null,
        },
      });
    }

    // Fijados de userA (3), fuera del orden natural para notar el salto; y uno
    // de userB que no debe afectar a userA.
    const pinsA: Array<[number, number]> = [
      [2, 30],
      [9, 10],
      [15, 20],
    ];
    for (const [indice, minutos] of pinsA) {
      const conv = sembradas[indice]!;
      const pinnedAt = new Date(base - minutos * 60_000);
      conv.pinnedAt = pinnedAt.toISOString();
      await db().insert(schema.conversationPin).values({
        id: newId("conversationPin"),
        organizationId: orgA,
        userId: userA,
        conversationId: conv.id,
        pinnedAt,
      });
    }
    await db().insert(schema.conversationPin).values({
      id: newId("conversationPin"),
      organizationId: orgA,
      userId: userB,
      conversationId: sembradas[0]!.id,
      pinnedAt: new Date(base),
    });

    // Una de prueba y una de otra organización: nunca salen.
    const contactTest = await crearContacto(orgA, { name: "Laboratorio" });
    await crearConversacion(orgA, contactTest, {
      isTest: true,
      lastMessageAt: new Date(base),
      unreadCount: 9,
    });
    const contactOtro = await crearContacto(orgB, { name: "Otro negocio" });
    await crearConversacion(orgB, contactOtro, { lastMessageAt: new Date(base) });

    // Conversaciones que esperan a una persona (077) sobre las mismas reglas.
    type Esperada = {
      id: string;
      nombre: string;
      channel: "whatsapp" | "instagram" | "tiktok" | "messenger";
      lastInboundAt: Date;
      handoffAt: Date | null;
      aiEnabled: boolean;
      updatedAt: Date;
      unread: number;
    };
    const esperadas: Esperada[] = [
      {
        id: newId("conversation"),
        nombre: "Espera Uno",
        channel: "whatsapp",
        lastInboundAt: new Date(base - 30 * 60_000),
        handoffAt: null,
        aiEnabled: false,
        updatedAt: new Date(base - 200 * 60_000),
        unread: 0,
      },
      {
        id: newId("conversation"),
        nombre: "Espera Dos",
        channel: "whatsapp",
        lastInboundAt: new Date(base - 25 * 60_000),
        handoffAt: new Date(base - 15 * 60_000),
        aiEnabled: true,
        updatedAt: new Date(base - 201 * 60_000),
        unread: 0,
      },
      {
        id: newId("conversation"),
        nombre: "Espera Tres",
        channel: "instagram",
        lastInboundAt: new Date(base - 3 * 24 * 3_600_000),
        handoffAt: new Date(base - 3 * 24 * 3_600_000),
        aiEnabled: true,
        updatedAt: new Date(base - 202 * 60_000),
        unread: 0,
      },
    ];
    for (const e of esperadas) {
      const contactId = await crearContacto(orgA, { name: e.nombre });
      await crearConversacion(orgA, contactId, {
        id: e.id,
        channel: e.channel,
        aiEnabled: e.aiEnabled,
        handoffAt: e.handoffAt,
        lastInboundAt: e.lastInboundAt,
        lastMessageAt: e.lastInboundAt,
        createdAt: new Date(base - 300 * 60_000),
        updatedAt: e.updatedAt,
        unreadCount: e.unread,
      });
      await crearMensaje(orgA, e.id, {
        direction: "in",
        createdAt: e.lastInboundAt,
        text: "ayuda",
      });
      if (e.nombre === "Espera Dos" && e.handoffAt) {
        // Despedida de la IA en el turno que escaló: no cuenta como respuesta.
        await crearMensaje(orgA, e.id, {
          direction: "out",
          aiGenerated: true,
          createdAt: e.handoffAt,
          text: "te paso con una persona",
        });
      }
      sembradas.push({
        id: e.id,
        pinnedAt: null,
        sortAt: e.lastInboundAt,
        dto: {
          id: e.id,
          contact: { name: e.nombre, phone: null },
          channel: e.channel,
          stageName: null,
          unreadCount: e.unread,
          anuncio: null,
          windowOpen: false,
          windowRemainingMs: 0,
          espera: null,
        },
      });
    }
    // No esperan: ventana cerrada, IA activa sin traspaso, y equipo respondió.
    const noEsperan = [
      { nombre: "Ventana Cerrada", lastInboundAt: new Date(base - 26 * 3_600_000), aiEnabled: false, handoffAt: null, teamOut: null as Date | null },
      { nombre: "IA Activa", lastInboundAt: new Date(base - 10 * 60_000), aiEnabled: true, handoffAt: null, teamOut: null },
      { nombre: "Ya Contestó", lastInboundAt: new Date(base - 40 * 60_000), aiEnabled: false, handoffAt: null, teamOut: new Date(base - 30 * 60_000) },
    ];
    for (const n of noEsperan) {
      const contactId = await crearContacto(orgA, { name: n.nombre });
      const id = await crearConversacion(orgA, contactId, {
        aiEnabled: n.aiEnabled,
        handoffAt: n.handoffAt,
        lastInboundAt: n.lastInboundAt,
        lastMessageAt: n.lastInboundAt,
        lastTeamOutAt: n.teamOut,
        createdAt: new Date(base - 300 * 60_000),
        updatedAt: new Date(base - 210 * 60_000),
      });
      await crearMensaje(orgA, id, { direction: "in", createdAt: n.lastInboundAt });
      sembradas.push({
        id,
        pinnedAt: null,
        sortAt: n.lastInboundAt,
        dto: {
          id,
          contact: { name: n.nombre, phone: null },
          channel: "whatsapp",
          stageName: null,
          unreadCount: 0,
          anuncio: null,
          windowOpen: false,
          windowRemainingMs: 0,
          espera: null,
        },
      });
    }

    return { sembradas, esperadas };
  }

  function ordenEsperado(
    sembradas: Array<{ id: string; pinnedAt: string | null; sortAt: Date }>,
    conFijados: boolean
  ): string[] {
    const porLista = [...sembradas].sort(
      (a, b) => b.sortAt.getTime() - a.sortAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
    );
    if (!conFijados) return porLista.map((c) => c.id);
    const fijados = sembradas
      .filter((c) => c.pinnedAt)
      .sort(
        (a, b) =>
          Date.parse(b.pinnedAt!) - Date.parse(a.pinnedAt!) ||
          (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
      );
    return [...fijados.map((c) => c.id), ...porLista.filter((c) => !c.pinnedAt).map((c) => c.id)];
  }

  async function recorrerConversaciones(
    orgId: string,
    userId: string | null,
    params: Omit<ParametrosConversaciones & { modo: "pagina" }, "modo">,
    ahora: Date
  ) {
    const paginas: Array<{ ids: string[]; conversaciones: Array<{ id: string; pinnedAt?: string | null }>; hayMas: boolean; cursorSiguiente: string | null }> = [];
    let cursor = params.cursor;
    for (let guardia = 0; guardia < 100; guardia++) {
      const p = await listConversationsPagina(
        orgId,
        userId,
        { ...params, ...(cursor ? { cursor } : {}) },
        ahora
      );
      paginas.push({
        ids: p.conversations.map((c) => c.id),
        conversaciones: p.conversations,
        hayMas: p.hayMas,
        cursorSiguiente: p.cursorSiguiente,
      });
      if (!p.hayMas) break;
      expect(p.cursorSiguiente).toBeTruthy();
      const leido = leerCursorConversacion(p.cursorSiguiente!);
      expect(leido, "cursor de conversaciones válido").not.toBeNull();
      cursor = leido!;
    }
    return paginas;
  }

  it("pagina en orden, fijados arriba sin repetirse y filtros con la semántica del cliente", async () => {
    const { sembradas, esperadas } = await sembrarEscenario();
    const todas = await listConversationsPagina(orgA, null, { limit: 100 }, AHORA);
    const dtoTodas = new Map(todas.conversations.map((c) => [c.id, c]));
    expect(todas.conversations).toHaveLength(sembradas.length);
    expect(todas.conversations.every((c) => c.contact.name !== "Laboratorio")).toBe(true);

    // Orden normal con límite 7, fijados de userA arriba, sin repetidos.
    const paginas = await recorrerConversaciones(orgA, userA, { limit: 7 }, AHORA);
    const idsRecorridos = paginas.flatMap((p) => p.ids);
    const esperadoUI = ordenEsperado(sembradas, true);
    expect(idsRecorridos).toEqual(esperadoUI);
    expect(new Set(idsRecorridos).size).toBe(idsRecorridos.length);
    for (const id of idsRecorridos) {
      const dto = dtoTodas.get(id)!;
      const fila = sembradas.find((s) => s.id === id)!;
      expect(paginas.flatMap((p) => p.conversaciones).find((c) => c.id === id)!.pinnedAt).toBe(
        fila.pinnedAt
      );
      expect(dto).toBeTruthy();
    }
    // Los fijados con sus horas ISO y en orden del más reciente al más viejo.
    expect(paginas[0]!.ids.slice(0, 3)).toEqual(
      sembradas
        .filter((c) => c.pinnedAt)
        .sort((a, b) => Date.parse(b.pinnedAt!) - Date.parse(a.pinnedAt!))
        .map((c) => c.id)
    );

    // Límite 1: parte los fijados entre páginas y al acabarlos empieza la lista.
    const paginasUna = await recorrerConversaciones(orgA, userA, { limit: 1 }, AHORA);
    expect(paginasUna.flatMap((p) => p.ids)).toEqual(esperadoUI);
    expect(paginasUna.length).toBeGreaterThan(5);

    // API v1: sin fijados ni pinnedAt, y los fijados de userA no se excluyen.
    const v1 = await recorrerConversaciones(orgA, null, { limit: 9 }, AHORA);
    expect(v1.flatMap((p) => p.ids)).toEqual(ordenEsperado(sembradas, false));
    expect(v1.flatMap((p) => p.conversaciones).every((c) => !("pinnedAt" in c))).toBe(true);

    // Búsqueda por nombre (sin acentos) y por dígitos del teléfono.
    const porNombre = await listConversationsPagina(
      orgA,
      userA,
      { limit: 100, q: "jose" },
      AHORA
    );
    const esperadoNombre = sembradas
      .filter((s) => matchesQuery("jose", { text: [s.dto.contact.name], phone: s.dto.contact.phone }))
      .map((s) => s.id);
    expect(porNombre.conversations.map((c) => c.id).sort()).toEqual(
      [...esperadoNombre].sort()
    );
    const porTelefono = await listConversationsPagina(
      orgA,
      userA,
      { limit: 100, q: "987 654" },
      AHORA
    );
    expect(porTelefono.conversations.map((c) => c.contact.name)).toEqual(["ANA LÓPEZ"]);
    const telefonoCorto = await listConversationsPagina(
      orgA,
      null,
      { limit: 100, q: "52" },
      AHORA
    );
    expect(telefonoCorto.conversations).toHaveLength(0);

    // Filtros: etapa, canal, no leídas, de anuncios y por vencer.
    const porEtapa = await listConversationsPagina(
      orgA,
      null,
      { limit: 100, stage: "Nuevo" },
      AHORA
    );
    expect(porEtapa.conversations.every((c) => c.stageName === "Nuevo")).toBe(true);
    expect(porEtapa.conversations.map((c) => c.id).sort()).toEqual(
      sembradas
        .filter((s) => s.dto.stageName === "Nuevo")
        .map((s) => s.id)
        .sort()
    );
    const porCanal = await listConversationsPagina(
      orgA,
      null,
      { limit: 100, channel: "instagram" },
      AHORA
    );
    expect(porCanal.conversations.every((c) => c.channel === "instagram")).toBe(true);
    expect(porCanal.conversations.map((c) => c.id).sort()).toEqual(
      sembradas
        .filter((s) => s.dto.channel === "instagram")
        .map((s) => s.id)
        .sort()
    );
    const noLeidas = await listConversationsPagina(
      orgA,
      null,
      { limit: 100, filter: "no_leidas" },
      AHORA
    );
    expect(noLeidas.conversations.every((c) => c.unreadCount > 0)).toBe(true);
    expect(noLeidas.conversations.map((c) => c.id).sort()).toEqual(
      sembradas
        .filter((s) => s.dto.unreadCount > 0)
        .map((s) => s.id)
        .sort()
    );
    const deAnuncios = await listConversationsPagina(
      orgA,
      null,
      { limit: 100, deAnuncios: true },
      AHORA
    );
    expect(deAnuncios.conversations.map((c) => c.contact.name).sort()).toEqual([
      "Cliente 07",
      "José Pérez",
    ]);
    expect(deAnuncios.conversations.every((c) => c.anuncio !== null)).toBe(true);
    const porVencerLista = await listConversationsPagina(
      orgA,
      null,
      { limit: 100, porVencer: true },
      AHORA
    );
    const idsPorVencer = porVencerLista.conversations.map((c) => c.id).sort();
    const idsEsperadosPorVencer = todas.conversations
      .filter((c) => porVencer(c))
      .map((c) => c.id)
      .sort();
    expect(idsPorVencer).toEqual(idsEsperadosPorVencer);
    expect(idsPorVencer.length).toBeGreaterThan(0);
    // Mismo filtro con fijados: los fijados que pasan el filtro van arriba y
    // los que no pasan no aparecen.
    const porCanalConPins = await listConversationsPagina(
      orgA,
      userA,
      { limit: 100, channel: "tiktok" },
      AHORA
    );
    const idsTiktokConPins = porCanalConPins.conversations.map((c) => c.id);
    expect(idsTiktokConPins.every((id) => dtoTodas.get(id)!.channel === "tiktok")).toBe(true);
    expect(new Set(idsTiktokConPins).size).toBe(idsTiktokConPins.length);
    // De los fijados de userA, solo el de TikTok pasa el filtro y va primero.
    expect(porCanalConPins.conversations[0]!.pinnedAt).toBeTruthy();
    expect(porCanalConPins.conversations.filter((c) => c.pinnedAt)).toHaveLength(1);
    expect(idsTiktokConPins).not.toContain(sembradas[9]!.id);
    expect(idsTiktokConPins).not.toContain(sembradas[15]!.id);

    // `filter=esperando`: mismas que la regla pura, de la que más lleva a la que menos.
    const esperandoPagina = await listConversationsPagina(
      orgA,
      null,
      { limit: 100, filter: "esperando" },
      AHORA
    );
    const esperandoEsperado = esperadas
      .slice()
      .sort(
        (a, b) => a.lastInboundAt.getTime() - b.lastInboundAt.getTime() || (a.id < b.id ? -1 : 1)
      )
      .map((e) => e.id);
    expect(esperandoPagina.conversations.map((c) => c.id)).toEqual(esperandoEsperado);
    expect(esperandoPagina.conversations.every((c) => c.espera !== null)).toBe(true);

    // La pestaña «Esperando» pagina con su propio orden y cursor.
    const paginasEsperando = await recorrerConversaciones(
      orgA,
      null,
      { limit: 1, filter: "esperando" },
      AHORA
    );
    expect(paginasEsperando.flatMap((p) => p.ids)).toEqual(esperandoEsperado);
    expect(paginasEsperando.every((p) => p.conversaciones.length <= 1)).toBe(true);

    // El cursor de una vista no vale para otra.
    const cursorUltimo = crearCursorConversacionLista(
      "ultimo",
      "2026-03-01T10:00:00.000000Z",
      "cv_x"
    );
    await expect(
      listConversationsPagina(orgA, null, { limit: 5, filter: "esperando", cursor: leerCursorConversacion(cursorUltimo)! }, AHORA)
    ).rejects.toThrow(/cursor/);
    const rutaCursorMalo = await conversacionesGET(
      sesionUI(orgA, userA),
      new Request(
        `http://x/api/conversations?filter=esperando&cursor=${encodeURIComponent(cursorUltimo)}`
      )
    );
    expect(rutaCursorMalo.status).toBe(422);
    expect((await rutaCursorMalo.json()).error.code).toBe("cursor_invalido");

    // `since` conserva la semántica de la lista (updatedAt > since).
    const since = new Date(AHORA.getTime() - 10 * 60_000);
    const conSince = await listConversations(orgA, since, AHORA);
    const paginadoSince = await listConversationsPagina(
      orgA,
      null,
      { limit: 100, since },
      AHORA
    );
    expect(paginadoSince.conversations.map((c) => c.id).sort()).toEqual(
      conSince.map((c) => c.id).sort()
    );

    // Una conversación que sube por un mensaje nuevo no hace perder a otra:
    // el cursor es keyset, el movimiento solo la saca del tramo que ya pasó.
    const page1 = await listConversationsPagina(orgA, null, { limit: 5 }, AHORA);
    expect(page1.hayMas).toBe(true);
    const originales = ordenEsperado(sembradas, false);
    const movida = originales[originales.length - 1]!;
    await db()
      .update(schema.conversation)
      .set({ lastMessageAt: new Date(AHORA.getTime() + 60_000) })
      .where(eq(schema.conversation.id, movida));
    const vistos = [...page1.conversations.map((c) => c.id)];
    let cursor = leerCursorConversacion(page1.cursorSiguiente!)!;
    for (;;) {
      const p = await listConversationsPagina(orgA, null, { limit: 5, cursor }, AHORA);
      vistos.push(...p.conversations.map((c) => c.id));
      if (!p.hayMas) break;
      cursor = leerCursorConversacion(p.cursorSiguiente!)!;
    }
    for (const id of originales) {
      if (id === movida) continue;
      expect(vistos.filter((v) => v === id), `no se pierde ${id}`).toHaveLength(1);
    }
    expect(vistos).not.toContain(movida);
    // Recargar la primera página la trae arriba; el cliente deduplica por id.
    const recarga = await listConversationsPagina(orgA, null, { limit: 5 }, AHORA);
    expect(recarga.conversations[0]!.id).toBe(movida);

    // El resumen coincide con el cálculo actual sobre toda la lista.
    const completa = await listConversations(orgA, undefined, AHORA);
    const esperaPura = completa
      .filter((c) => estaEsperando(c, AHORA.getTime()))
      .sort((a, b) => Date.parse(a.espera!.desde) - Date.parse(b.espera!.desde))
      .map((c) => ({
        id: c.id,
        nombre: c.contact.name,
        desde: c.espera!.desde,
        hasta: c.espera!.hasta,
      }));
    const resumen = await resumenConversaciones(orgA, AHORA);
    expect(resumen.noLeidos).toBe(completa.reduce((a, c) => a + c.unreadCount, 0));
    expect(resumen.chatsSinLeer).toBe(completa.filter((c) => c.unreadCount > 0).length);
    expect(resumen.total).toBe(completa.length);
    const porCanalEsperado = completa.reduce<Record<string, number>>((acc, c) => {
      acc[c.channel] = (acc[c.channel] ?? 0) + 1;
      return acc;
    }, {});
    expect(resumen.porCanal).toEqual(porCanalEsperado);
    expect(resumen.esperando.total).toBe(esperaPura.length);
    expect(resumen.esperando.masAntiguoDesde).toBe(esperaPura[0]?.desde ?? null);
    expect(
      resumen.esperando.clientes.map(({ id, nombre, desde, hasta }) => ({ id, nombre, desde, hasta }))
    ).toEqual(esperaPura);
    // Las de prueba y las de otra organización no cuentan.
    expect(resumen.noLeidos).toBe(completa.reduce((a, c) => a + c.unreadCount, 0));
    expect(esperaPura.map((e) => e.nombre)).toEqual(["Espera Tres", "Espera Uno", "Espera Dos"]);

    // Ruta del resumen y formas HTTP (legado intacto y modo nuevo).
    const resumenHttp = await resumenGET(sesionUI(orgA, userA));
    expect(resumenHttp.status).toBe(200);
    expect(await resumenHttp.json()).toEqual(JSON.parse(JSON.stringify(resumen)));

    const legadoUI = await conversacionesGET(
      sesionUI(orgA, userA),
      new Request("http://x/api/conversations")
    );
    const cuerpoLegado = await legadoUI.json();
    expect(Object.keys(cuerpoLegado)).toEqual(["conversations"]);
    expect(cuerpoLegado.conversations.some((c: { pinnedAt?: unknown }) => c.pinnedAt)).toBe(true);
    expect(cuerpoLegado.conversations.map((c: { id: string }) => c.id).sort()).toEqual(
      [...ordenEsperado(sembradas, false)].sort()
    );

    const legadoV1 = await conversacionesGET(
      sesionV1(orgA),
      new Request("http://x/api/conversations")
    );
    const cuerpoLegadoV1 = await legadoV1.json();
    expect(cuerpoLegadoV1.conversations.every((c: object) => !("pinnedAt" in c))).toBe(true);

    const legadoEsperando = await conversacionesGET(
      sesionV1(orgA),
      new Request("http://x/api/conversations?filter=esperando")
    );
    const cuerpoEsperando = await legadoEsperando.json();
    expect(cuerpoEsperando.conversations.map((c: { id: string }) => c.id)).toEqual(
      esperandoEsperado
    );
    expect(
      cuerpoEsperando.conversations.every((c: { minutosEsperando: unknown }) => typeof c.minutosEsperando === "number")
    ).toBe(true);

    const paginaHttp = await conversacionesGET(
      sesionV1(orgA),
      new Request(
        `http://x/api/conversations?limit=1&filter=esperando`
      )
    );
    const cuerpoPaginaHttp = await paginaHttp.json();
    expect(cuerpoPaginaHttp.conversations.map((c: { id: string }) => c.id)).toEqual([
      esperandoEsperado[0],
    ]);
    expect(cuerpoPaginaHttp.hayMas).toBe(true);
    expect(cuerpoPaginaHttp.cursorSiguiente).toBeTruthy();
    expect(typeof cuerpoPaginaHttp.conversations[0].minutosEsperando).toBe("number");

    for (const [consulta, codigo] of [
      ["filter=otro", "filtro_desconocido"],
      ["limit=0", "parametros_invalidos"],
      ["cursor=basura", "cursor_invalido"],
      ["channel=telegrama", "parametros_invalidos"],
    ] as const) {
      const r = await conversacionesGET(
        sesionUI(orgA, userA),
        new Request(`http://x/api/conversations?${consulta}`)
      );
      expect(r.status, consulta).toBe(422);
      expect((await r.json()).error.code, consulta).toBe(codigo);
    }

    // La UI con sesión recibe pinnedAt en el modo paginado también.
    const paginaUIHttp = await conversacionesGET(
      sesionUI(orgA, userA),
      new Request("http://x/api/conversations?limit=10")
    );
    const cuerpoUI = await paginaUIHttp.json();
    expect(cuerpoUI.conversations).toHaveLength(10);
    expect(cuerpoUI.hayMas).toBe(true);
    expect(cuerpoUI.conversations[0].pinnedAt).toBeTruthy();
  }, 30_000);
});
