import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

/** 135 — El ancla de «Ver en el chat» en Postgres aislado y migrado. */
const URL_AISLADA = process.env.PEDIDO_CHAT_TEST_DATABASE_URL;
if (URL_AISLADA) {
  Object.assign(process.env, {
    DATABASE_URL: URL_AISLADA,
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "chat-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "chat-test",
    PEDIDOS: "on",
  });
}

const sesion = vi.hoisted(() => ({ actual: {} as Record<string, unknown> }));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => sesion.actual,
  UnauthorizedError: class extends Error {},
}));

describe.skipIf(!URL_AISLADA)("del pedido a su momento en el chat", () => {
  const org = `org_${randomUUID()}`;
  const otra = `org_${randomUUID()}`;
  const hora = (h: number) => new Date(Date.UTC(2026, 0, 1, h));
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;

  beforeAll(async () => {
    const m = await import("@/lib/db");
    db = m.getDb();
    schema = m.schema;
    await db.insert(schema.organization).values([{ id: org, name: "Negocio QA" }, { id: otra, name: "Otro QA" }]);
  });

  async function chat(organizationId = org, isTest = false) {
    const contactId = `ct_${randomUUID()}`;
    const id = `cv_${randomUUID()}`;
    await db.insert(schema.contact).values({ id: contactId, organizationId, name: "Ana", waIdentity: contactId });
    await db.insert(schema.conversation).values({ id, organizationId, contactId, isTest });
    return { id, contactId };
  }
  async function mensaje(conversationId: string, id: string, createdAt: Date, organizationId = org) {
    await db.insert(schema.message).values({ id, organizationId, conversationId, direction: "in", type: "text", text: "hola", createdAt });
    return id;
  }
  async function pedido(contactId: string, conversationId: string | null, createdAt: Date, organizationId = org) {
    const id = `ord_${randomUUID()}`;
    await db.insert(schema.customerOrder).values({ id, organizationId, contactId, conversationId, status: "borrador", totalMinor: 0, subtotalMinor: 0, currency: "USD", createdAt });
    return id;
  }
  const resolver = async (orderId: string, organizationId = org) =>
    (await import("@/server/orders/chat")).chatDelPedido(organizationId, orderId);

  it("elige el último mensaje en o antes de crear el pedido", async () => {
    const c = await chat();
    const p = `msg_${randomUUID()}`;
    await mensaje(c.id, `${p}a`, hora(1));
    await mensaje(c.id, `${p}b`, hora(2));
    await mensaje(c.id, `${p}c`, hora(3));
    const o = await pedido(c.contactId, c.id, hora(2));
    expect(await resolver(o)).toEqual({ conversationId: c.id, messageId: `${p}b` });
  });

  it("con empate de hora decide por id, siempre igual", async () => {
    const c = await chat();
    const p = `msg_${randomUUID()}`;
    await mensaje(c.id, `${p}b`, hora(2));
    await mensaje(c.id, `${p}a`, hora(2));
    expect((await resolver(await pedido(c.contactId, c.id, hora(2))))?.messageId).toBe(`${p}b`);
    expect((await resolver(await pedido(c.contactId, c.id, hora(1))))?.messageId).toBe(`${p}a`);
  });

  it("sin mensajes previos toma el primero posterior; sin mensajes, solo el chat", async () => {
    const c = await chat();
    const o = await pedido(c.contactId, c.id, hora(1));
    expect(await resolver(o)).toEqual({ conversationId: c.id, messageId: null });
    const p = `msg_${randomUUID()}`;
    await mensaje(c.id, `${p}a`, hora(3));
    await mensaje(c.id, `${p}b`, hora(4));
    expect((await resolver(o))?.messageId).toBe(`${p}a`);
  });

  it("compara microsegundos y no elige mensajes de otra organización", async () => {
    const c = await chat();
    const o = await pedido(c.contactId, c.id, hora(1));
    const p = `msg_${randomUUID()}`;
    const anterior = await mensaje(c.id, `${p}a`, hora(1));
    const posterior = await mensaje(c.id, `${p}b`, hora(1));
    await mensaje(c.id, `${p}c`, hora(1), otra);
    await db.update(schema.customerOrder).set({ createdAt: sql`${schema.customerOrder.createdAt} + interval '2 microseconds'` }).where(eq(schema.customerOrder.id, o));
    await db.update(schema.message).set({ createdAt: sql`${schema.message.createdAt} + interval '3 microseconds'` }).where(eq(schema.message.id, posterior));
    const chatDelPedido = await resolver(o);
    expect(chatDelPedido).toEqual({ conversationId: c.id, messageId: anterior });
  });

  it("no hay chat para otra organización, otro contacto, prueba o sin conversación", async () => {
    const c = await chat();
    const ajeno = await chat();
    const prueba = await chat(org, true);
    const o = await pedido(c.contactId, c.id, hora(1));
    expect(await resolver(o, otra)).toBeNull();
    const cOtra = await chat(otra);
    expect(await resolver(await pedido(cOtra.contactId, cOtra.id, hora(1)))).toBeNull();
    expect(await resolver(await pedido(c.contactId, ajeno.id, hora(1)))).toBeNull();
    expect(await resolver(await pedido(prueba.contactId, prueba.id, hora(1)))).toBeNull();
    expect(await resolver(await pedido(c.contactId, null, hora(1)))).toBeNull();
    expect(await resolver("ord_no_existe")).toBeNull();
    await db.delete(schema.conversation).where(eq(schema.conversation.id, c.id));
    expect(await resolver(o)).toBeNull();
  });

  it("la ruta exige ver pedidos y conversaciones", async () => {
    const c = await chat();
    await db.update(schema.contact).set({ nationalId: "cedula-interna" }).where(eq(schema.contact.id, c.contactId));
    const o = await pedido(c.contactId, c.id, hora(1));
    await db.update(schema.customerOrder).set({ paymentFollowUpNote: "nota interna" }).where(eq(schema.customerOrder.id, o));
    const messageId = await mensaje(c.id, `msg_${randomUUID()}`, hora(1));
    const { GET } = await import("@/app/api/orders/[id]/chat/route");
    const pedir = async (...permitidos: string[]) => {
      sesion.actual = { userId: "u", organizationId: org, role: "member", efectivos: { permitidos } };
      return GET(new Request(`http://localhost:3000/api/orders/${o}/chat`), { params: Promise.resolve({ id: o }) });
    };
    const permitido = await pedir("pedidos.ver", "conversaciones.ver");
    expect(permitido.status).toBe(200);
    expect(await permitido.json()).toEqual({ conversationId: c.id, messageId });
    expect((await pedir("pedidos.ver")).status).toBe(403);
    expect((await pedir("conversaciones.ver")).status).toBe(403);
  });
});
