import { randomUUID } from "node:crypto";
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
  async function mensaje(conversationId: string, id: string, createdAt: Date) {
    await db.insert(schema.message).values({ id, organizationId: org, conversationId, direction: "in", type: "text", text: "hola", createdAt });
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

  it("no hay chat para otra organización, otro contacto, prueba o sin conversación", async () => {
    const c = await chat();
    const ajeno = await chat();
    const prueba = await chat(org, true);
    const o = await pedido(c.contactId, c.id, hora(1));
    expect(await resolver(o, otra)).toBeNull();
    expect(await resolver(await pedido(c.contactId, ajeno.id, hora(1)))).toBeNull();
    expect(await resolver(await pedido(prueba.contactId, prueba.id, hora(1)))).toBeNull();
    expect(await resolver(await pedido(c.contactId, null, hora(1)))).toBeNull();
    expect(await resolver("ord_no_existe")).toBeNull();
  });

  it("la ruta exige ver pedidos y conversaciones", async () => {
    const c = await chat();
    const o = await pedido(c.contactId, c.id, hora(1));
    const { GET } = await import("@/app/api/orders/[id]/chat/route");
    const pedir = async (...permitidos: string[]) => {
      sesion.actual = { userId: "u", organizationId: org, role: "member", efectivos: { permitidos } };
      return (await GET(new Request(`http://localhost:3000/api/orders/${o}/chat`), { params: Promise.resolve({ id: o }) })).status;
    };
    expect(await pedir("pedidos.ver", "conversaciones.ver")).toBe(200);
    expect(await pedir("pedidos.ver")).toBe(403);
    expect(await pedir("conversaciones.ver")).toBe(403);
  });
});
