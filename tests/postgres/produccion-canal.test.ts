/**
 * Primera salida a producción: primer propietario, envío sin duplicados y
 * acuses. Contra una base aislada con las migraciones y SIN organizaciones:
 * ORDERS_TEST_DATABASE_URL=… pnpm vitest run -c tests/postgres/vitest.config.ts produccion-canal
 */
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuth } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { MetaApiError } from "@/lib/meta/client";
import { sendText } from "@/server/inbox/send";
import { forwardMessage } from "@/server/inbox/forward-message";
import { purgarEnvios, RETENCION_DE_CLAVES_MS } from "@/server/inbox/envio-unico";
import { businessTimezone } from "@/server/analytics/period";
import { restablecerContrasena } from "@/lib/auth/restablecer-contrasena";
import { seedDemo } from "@/server/seed/demo";
import { applyStatusUpdate } from "@/server/inbox/status";
import { usarPostgresDePedidos } from "./fixture-pedidos";

// Función propia y no `vi.fn`: el espía guarda la promesa rechazada y hace
// fallar la prueba aunque el envío la capture.
const meta = vi.hoisted(() => ({ llamadas: 0, responder: async (): Promise<unknown> => ({}) }));
vi.mock("@/lib/meta/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/meta/client")>()),
  graphRequest: () => {
    meta.llamadas++;
    return meta.responder();
  },
}));
vi.mock("@/server/whatsapp/credentials", () => ({
  getCredentialsByOrg: async (organizationId: string) => ({
    organizationId, phoneNumberId: "pn", token: "t", status: "connected",
  }),
  markReconnectRequired: async () => {},
}));

vi.stubEnv("APP_BASE_URL", "http://localhost:3999");
vi.stubEnv("BETTER_AUTH_SECRET", "secreto-de-prueba-largo-123456");
vi.stubEnv("ENCRYPTION_KEY", randomBytes(32).toString("base64"));
vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "verificacion-de-prueba");

const { organizacion, contacto } = usarPostgresDePedidos();

// Primero: necesita la instancia sin organización.
describe("primer propietario con CODIGO_INSTALACION", () => {
  const alta = (codigo?: string, zona = "America/Guayaquil") =>
    getAuth().handler(
      new Request("http://localhost:3999/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3999",
          "x-zona-horaria": zona,
          ...(codigo === undefined ? {} : { "x-codigo-instalacion": encodeURIComponent(codigo) }),
        },
        body: JSON.stringify({ name: "Dueña", email: `d${Date.now()}${Math.random()}@qa.invalid`, password: "clave-larga-1234" }),
      })
    );

  it("el endpoint directo de Better Auth lo exige; con él, queda propietaria", async () => {
    vi.stubEnv("ALLOW_SIGNUP", "");
    vi.stubEnv("CODIGO_INSTALACION", "código-secreto");
    const orgs = async () => (await getDb().select().from(schema.organization)).length;
    expect(await orgs()).toBe(0);
    expect((await alta()).status).toBe(403);
    expect((await alta("otro")).status).toBe(403);
    expect(await orgs()).toBe(0);
    expect((await alta("código-secreto")).status).toBe(200);
    expect(await orgs()).toBe(1);
    const [org] = await getDb().select().from(schema.organization);
    expect(await businessTimezone(org!.id)).toBe("America/Guayaquil");

    // Contraseña olvidada: cambia y cierra sesiones.
    const [persona] = await getDb().select().from(schema.user);
    expect(await getDb().select().from(schema.session)).not.toHaveLength(0);
    expect(await restablecerContrasena(getDb(), "nadie@qa.invalid", "otra-clave-9876")).toBe(false);
    expect(await restablecerContrasena(getDb(), persona!.email.toUpperCase(), "otra-clave-9876")).toBe(true);
    expect(await getDb().select().from(schema.session)).toHaveLength(0);
    const entrar = (password: string) =>
      getAuth().api.signInEmail({ body: { email: persona!.email, password }, headers: new Headers() });
    await expect(entrar("clave-larga-1234")).rejects.toBeTruthy();
    await expect(entrar("otra-clave-9876")).resolves.toBeTruthy();

    // Con propietario, el código ya no abre nada.
    expect((await alta("código-secreto")).status).toBe(403);
    await getDb().delete(schema.organization);
    await getDb().delete(schema.user);
    vi.stubEnv("CODIGO_INSTALACION", "");
  });
});

async function conversacion() {
  const organizationId = await organizacion();
  const contactId = await contacto(organizationId);
  await getDb().update(schema.contact).set({ phone: "5215511112222" }).where(eq(schema.contact.id, contactId));
  const id = newId("conversation");
  await getDb().insert(schema.conversation).values({ id, organizationId, contactId, lastInboundAt: new Date() });
  return { organizationId, conversationId: id };
}
const salientes = (conversationId: string) =>
  getDb().select().from(schema.message).where(eq(schema.message.conversationId, conversationId));

describe("envío con clave de cliente", () => {
  beforeEach(() => {
    meta.llamadas = 0;
  });
  const acepta = async () => ({ messages: [{ id: newId("message") }] });
  const sinRed = async () => {
    throw new MetaApiError("sin red", { status: 0 });
  };

  it("repetir la clave no vuelve a llamar a Meta, ni en paralelo", async () => {
    const c = await conversacion();
    meta.responder = acepta;
    const envio = { ...c, text: "hola", clientKey: "clave-uno-123" };
    const [a, b] = await Promise.allSettled([sendText(envio), sendText(envio)]);
    expect([a.status, b.status]).toContain("fulfilled");
    const tercero = await sendText(envio);
    expect(tercero.messageId).toBe((await salientes(c.conversationId))[0]!.id);
    expect(meta.llamadas).toBe(1);
    expect(await salientes(c.conversationId)).toHaveLength(1);
  });

  it("respuesta perdida: queda en duda en el hilo y reintentar no duplica", async () => {
    const c = await conversacion();
    meta.responder = sinRed;
    const envio = { ...c, text: "hola", clientKey: "clave-dos-123" };
    await expect(sendText(envio)).rejects.toMatchObject({ code: "send_unknown" });
    await expect(sendText(envio)).rejects.toMatchObject({ code: "send_unknown" });
    expect(meta.llamadas).toBe(1);
    const filas = await salientes(c.conversationId);
    expect(filas).toMatchObject([{ status: "pending", error: "No sabemos si llegó: revisa antes de reenviar" }]);
  });

  it("un rechazo confirmado se puede reintentar", async () => {
    const c = await conversacion();
    meta.responder = async () => {
      meta.responder = acepta;
      throw new MetaApiError("no", { status: 400, code: 131026 });
    };
    const envio = { ...c, text: "hola", clientKey: "clave-tres-123" };
    await expect(sendText(envio)).rejects.toMatchObject({ code: "meta_error" });
    await expect(sendText(envio)).resolves.toHaveProperty("messageId");
    expect(meta.llamadas).toBe(2);
  });

  it("sin clave (bot, API v1) nada cambia", async () => {
    const c = await conversacion();
    meta.responder = sinRed;
    await expect(sendText({ ...c, text: "hola" })).rejects.toMatchObject({ code: "meta_unavailable" });
    expect(await salientes(c.conversationId)).toHaveLength(0);
  });
});

describe("reenvío, purga y demo", () => {
  it("reenviar con la misma clave sale una vez; la clave se purga a la semana", async () => {
    const c = await conversacion();
    const origen = await mensajeAReenviar(c.organizationId);
    meta.llamadas = 0;
    meta.responder = async () => ({ messages: [{ id: newId("message") }] });
    const envio = { organizationId: c.organizationId, conversationId: c.conversationId, sourceMessageId: origen, clientKey: "clave-reenvio-1" };
    const a = await forwardMessage(envio);
    expect(await forwardMessage(envio)).toEqual(a);
    expect(meta.llamadas).toBe(1);
    const claves = async () =>
      (await getDb().select().from(schema.sendRequest).where(eq(schema.sendRequest.organizationId, c.organizationId))).length;
    await purgarEnvios(new Date(Date.now() + 60_000));
    expect(await claves()).toBe(1);
    await purgarEnvios(new Date(Date.now() + RETENCION_DE_CLAVES_MS + 86_400_000));
    expect(await claves()).toBe(0);
  });

  it("sin --reset la demo no borra conocimiento real", async () => {
    const organizationId = await organizacion();
    await getDb().insert(schema.kbEntry).values({
      id: newId("kbEntry"), organizationId, kind: "qa", question: "¿Abren domingo?", answer: "No",
    });
    await expect(seedDemo(getDb() as never, organizationId)).rejects.toThrow(/no son de la demo/);
    expect(await getDb().select().from(schema.kbEntry).where(eq(schema.kbEntry.organizationId, organizationId))).toHaveLength(1);
  });
});

/** Un mensaje de texto en OTRA conversación de la organización, para reenviarlo. */
async function mensajeAReenviar(organizationId: string): Promise<string> {
  const contactId = await contacto(organizationId);
  const conversationId = newId("conversation");
  await getDb().insert(schema.conversation).values({ id: conversationId, organizationId, contactId, lastInboundAt: new Date() });
  const id = newId("message");
  await getDb().insert(schema.message).values({ id, organizationId, conversationId, direction: "in", text: "precio", status: "delivered" });
  return id;
}

describe("acuses", () => {
  it("un delivered que se cruza con un read no lo degrada", async () => {
    const c = await conversacion();
    const id = newId("message");
    const wamid = `wamid.${id}`;
    await getDb().insert(schema.message).values({
      id, organizationId: c.organizationId, conversationId: c.conversationId,
      direction: "out", waMessageId: wamid, status: "sent",
    });
    let tardio!: Promise<unknown>;
    await getDb().transaction(async (tx) => {
      await tx.update(schema.message).set({ status: "read" }).where(eq(schema.message.id, id));
      // Lee «sent» (aún sin commit) y su UPDATE queda esperando la fila.
      tardio = applyStatusUpdate(c.organizationId, { id: wamid, status: "delivered", timestamp: "0" });
      for (let i = 0; i < 100; i++) {
        const [w] = await tx.execute(sql`select count(*)::int n from pg_locks where not granted`);
        if ((w as { n: number }).n > 0) break;
        await new Promise((r) => setImmediate(r));
      }
    });
    await tardio;
    expect((await salientes(c.conversationId))[0]!.status).toBe("read");
  });
});
