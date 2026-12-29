import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { ingestInboundMessage, processEchoesValue } from "@/server/inbox/ingest";
import { guardarEvento } from "@/server/webhooks/eventos";
import { procesarFuente } from "@/server/webhooks/procesar";
import { procesarEvento } from "@/server/webhooks/worker";
import { usarPostgresDePedidos } from "./fixture-pedidos";

/**
 * 047 — Un evento que falla a medias se reintenta. La ingesta debe completar
 * lo que faltó sin duplicar nada. Los fallos se inyectan con triggers en
 * Postgres real.
 */

const h = vi.hoisted(() => ({ publish: vi.fn(), org: "" }));
vi.mock("@/server/events/bus", () => ({ publish: h.publish }));
vi.mock("@/server/dispatch/worker", () => ({ iniciarWorker: () => {}, programarTanda: () => {} }));
vi.mock("@/server/whatsapp/escribiendo", () => ({ mostrarEscribiendo: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/server/whatsapp/media", () => ({ ensureAssetAvailable: vi.fn(async () => null) }));
vi.mock("@/server/whatsapp/credentials", () => ({
  getCredentialsByPhoneNumberId: async () => ({ organizationId: h.org }),
  getCredentialsByOrg: async () => null,
}));

const { db, organizacion } = usarPostgresDePedidos();

beforeAll(() => {
  vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
  vi.stubEnv("BETTER_AUTH_SECRET", "secreto-de-prueba-123456789012");
  vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "prueba-ingesta");
  vi.stubEnv("BRAIN_DISPATCH_URL", "http://127.0.0.1:9/turno");
  vi.stubEnv("BOT_API_KEY", "llave-de-prueba-123456789012");
  vi.stubEnv("AGENTE_IA", "");
});

let org: string;
let phone: string;
let n = 0;

beforeEach(async () => {
  org = await organizacion();
  h.org = org;
  h.publish.mockReset();
  phone = `52555${String(Date.now()).slice(-6)}${++n}`;
  await db().insert(schema.agentProfile).values({
    id: newId("agentProfile"), organizationId: org, enabled: true, reactivateAfterHours: 1,
  });
  await db().insert(schema.pipelineStage).values({
    id: newId("stage"), organizationId: org, name: "Nuevo", position: 0, kind: "open",
  });
});

afterEach(async () => {
  await quitarFallo();
});

type Fallo = [tabla: string, operacion: "INSERT" | "UPDATE"];

/** Transitorio por defecto (40001); `P0001` es el que se repetiría siempre. */
async function inyectarFallo([tabla, operacion]: Fallo, errcode = "40001") {
  await getSql().unsafe(
    `create or replace function falla_prueba() returns trigger language plpgsql as $$ begin raise exception 'fallo inyectado' using errcode = '${errcode}'; end $$`
  );
  await getSql().unsafe(
    `create trigger falla_prueba before ${operacion} on "${tabla}" for each row execute function falla_prueba()`
  );
}

async function quitarFallo() {
  const filas = await getSql().unsafe(
    `select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'falla_prueba'`
  );
  for (const f of filas) await getSql().unsafe(`drop trigger falla_prueba on "${f.relname}"`);
}

const SEG = 1_790_000_000;
const hora = (s = SEG) => new Date(s * 1000);

function entrante(over: Partial<Parameters<typeof ingestInboundMessage>[0]> = {}) {
  return ingestInboundMessage({
    organizationId: org,
    identity: { identity: phone, phone, waUserId: null, profileName: "Cliente" },
    waMessageId: `wamid.${phone}`,
    type: "image",
    text: null,
    timestamp: String(SEG),
    media: {
      kind: "image", waMediaId: "media-1", mimeType: "image/jpeg", fileName: null,
      caption: null, payload: null, fetchStatus: "pending",
    },
    ...over,
  });
}

const echo = (id = `wamid.eco.${phone}`, seg = SEG) =>
  processEchoesValue({
    metadata: { phone_number_id: "pn" },
    message_echoes: [{ to: phone, id, timestamp: String(seg), type: "image", image: { id: "media-eco" } }],
  } as never);

async function estado() {
  const messages = await db().select().from(schema.message).where(eq(schema.message.organizationId, org));
  const [conv] = await db().select().from(schema.conversation).where(eq(schema.conversation.organizationId, org));
  const assets = await db().select().from(schema.mediaAsset).where(eq(schema.mediaAsset.organizationId, org));
  const leads = await db().select().from(schema.lead).where(eq(schema.lead.organizationId, org));
  const nacimientos = await db().select().from(schema.leadStageEvent).where(eq(schema.leadStageEvent.organizationId, org));
  const dispatches = await db().select().from(schema.dispatch).where(eq(schema.dispatch.organizationId, org));
  return { messages, conv: conv!, assets, leads, nacimientos, dispatches };
}

async function completo() {
  const e = await estado();
  expect(e.messages).toHaveLength(1);
  expect(e.conv.unreadCount).toBe(1);
  expect(e.conv.lastInboundAt).toEqual(hora());
  expect(e.conv.lastMessageAt).toEqual(hora());
  expect(e.leads).toHaveLength(1);
  expect(e.leads[0]!.lastActivityAt).toEqual(hora());
  expect(e.nacimientos).toHaveLength(1);
  expect(e.assets).toHaveLength(1);
  expect(e.messages[0]!.mediaAssetId).toBe(e.assets[0]!.id);
  expect(e.dispatches).toHaveLength(1);
  expect(e.dispatches[0]!.messageIds).toEqual([e.messages[0]!.id]);
}

const PERSISTENTE = "P0001";

/** Primer intento con un fallo transitorio; después, el reintento del barrido. */
async function fallarYReintentar(
  fallo: Fallo,
  intento: () => Promise<void>,
  errcode?: string
) {
  await inyectarFallo(fallo, errcode);
  h.publish.mockClear();
  await expect(intento()).rejects.toThrow();
  // Nada a medias: ni mensajes nuevos ni avisos de un bloque revertido.
  expect(h.publish).not.toHaveBeenCalled();
  await quitarFallo();
  await intento();
}

/** Contacto, conversación y lead ya existentes, sin mensajes. */
async function previa(conv: Partial<typeof schema.conversation.$inferInsert> = {}) {
  const contactId = newId("contact");
  await db().insert(schema.contact).values({
    id: contactId, organizationId: org, name: "Cliente", phone, waIdentity: phone,
  });
  const id = newId("conversation");
  await db().insert(schema.conversation).values({ id, organizationId: org, contactId, ...conv });
  return { id, contactId };
}

describe("fallo a medias y reintento del entrante", () => {
  it.each<[string, Fallo]>([
    ["registrar el adjunto", ["media_asset", "INSERT"]],
    ["ligar el adjunto", ["message", "UPDATE"]],
    ["actualizar la conversación", ["conversation", "UPDATE"]],
    ["crear el lead", ["lead", "INSERT"]],
    ["anotar el nacimiento del lead", ["lead_stage_event", "INSERT"]],
    ["encolar el despacho", ["dispatch", "INSERT"]],
  ])("falla al %s: el reintento deja todo una sola vez", async (_nombre, fallo) => {
    await fallarYReintentar(fallo, () => entrante());
    await completo();
  });

  it("falla al actualizar la actividad de un lead existente", async () => {
    await entrante({ waMessageId: `previo.${phone}`, type: "text", text: "hola", media: null, despertar: false, timestamp: String(SEG - 10) });
    await fallarYReintentar(["lead", "UPDATE"], () => entrante());
    const e = await estado();
    expect(e.messages).toHaveLength(2);
    expect(e.conv.unreadCount).toBe(2);
    expect(e.leads[0]!.lastActivityAt).toEqual(hora());
    expect(e.assets).toHaveLength(1);
    expect(e.dispatches).toHaveLength(1);
  });

  it("falla al anotar en un despacho ya pendiente", async () => {
    await entrante({ waMessageId: `previo.${phone}`, type: "text", text: "hola", media: null, timestamp: String(SEG - 10) });
    await fallarYReintentar(["dispatch", "UPDATE"], () => entrante());
    const e = await estado();
    expect(e.conv.unreadCount).toBe(2);
    expect(e.dispatches).toHaveLength(1);
    expect(e.dispatches[0]!.messageIds).toEqual(expect.arrayContaining(e.messages.map((m) => m.id)));
    expect(e.dispatches[0]!.messageIds).toHaveLength(2);
  });

  it("falla al devolver la conversación a la IA", async () => {
    await previa({ aiEnabled: false, handoffAt: hora(SEG - 90_000), handoffReason: "cliente" });
    await fallarYReintentar(["ia_vuelta", "INSERT"], () => entrante());
    const e = await estado();
    expect(e.conv.handoffAt).toBeNull();
    expect(e.conv.unreadCount).toBe(1);
    expect(e.dispatches).toHaveLength(1);
  });

  it("falla el tiempo real: el reintento no duplica nada", async () => {
    h.publish.mockImplementationOnce(() => { throw new Error("bus caído"); });
    await entrante().catch(() => {});
    await entrante();
    await completo();
  });
});

const tipos = () => h.publish.mock.calls.map(([, e]) => (e as { type: string }).type);

describe("errores transitorios de Postgres", () => {
  it.each(["40P01", "55P03", "53200", "57014", "08006"])(
    "%s: revierte todo y el reintento completa una sola vez",
    async (errcode) => {
      await fallarYReintentar(["dispatch", "INSERT"], () => entrante(), errcode);
      await completo();
    }
  );
});

describe("fallo que se repetiría siempre: bandeja primero", () => {
  it("en el despacho: mensaje visible, traspaso «error», sin turno y sin lanzar", async () => {
    await inyectarFallo(["dispatch", "INSERT"], PERSISTENTE);
    await entrante();
    const e = await estado();
    expect(e.messages).toHaveLength(1);
    expect(e.assets).toHaveLength(1);
    expect(e.leads).toHaveLength(1);
    expect(e.conv).toMatchObject({ unreadCount: 1, aiEnabled: false, handoffReason: "error" });
    expect(e.conv.handoffAt).not.toBeNull();
    expect(e.conv.lastInboundAt).toEqual(hora());
    expect(e.dispatches).toHaveLength(0);
    expect(tipos()).toContain("message.new");
  });

  it("el evento del webhook queda procesado", async () => {
    const payload = {
      entry: [{ changes: [{ field: "messages", value: {
        metadata: { phone_number_id: "pn" },
        messages: [{ from: phone, id: `wamid.${phone}`, timestamp: String(SEG), type: "text", text: { body: "hola" } }],
      } }] }],
    };
    const { id } = await guardarEvento({
      organizationId: org, fuente: "whatsapp", payload, rawBody: JSON.stringify(payload),
    });
    await inyectarFallo(["dispatch", "INSERT"], PERSISTENTE);
    await procesarEvento(id);
    const [fila] = await db().select().from(schema.webhookEvent).where(eq(schema.webhookEvent.id, id));
    expect(fila!.status).toBe("procesado");
    expect((await estado()).messages).toHaveLength(1);
  });

  it.each<[string, Fallo]>([
    ["crear el lead", ["lead", "INSERT"]],
    ["anotar el nacimiento del lead", ["lead_stage_event", "INSERT"]],
  ])("al %s: se deshace el lead y su aviso, y el turno sale", async (_n, fallo) => {
    await inyectarFallo(fallo, PERSISTENTE);
    await entrante();
    const e = await estado();
    expect(e.leads).toHaveLength(0);
    expect(e.nacimientos).toHaveLength(0);
    expect(e.assets).toHaveLength(1);
    expect(e.dispatches).toHaveLength(1);
    expect(e.conv).toMatchObject({ unreadCount: 1, handoffAt: null });
    expect(tipos()).not.toContain("pipeline.updated");
    expect(tipos()).toContain("message.new");
  });

  it.each<[string, Fallo]>([
    ["registrar", ["media_asset", "INSERT"]],
    ["ligar", ["message", "UPDATE"]],
  ])("al %s el adjunto: el mensaje entra sin él y el turno sale", async (_n, fallo) => {
    const { ensureAssetAvailable } = await import("@/server/whatsapp/media");
    vi.mocked(ensureAssetAvailable).mockClear();
    await inyectarFallo(fallo, PERSISTENTE);
    await entrante();
    const e = await estado();
    expect(e.messages).toHaveLength(1);
    expect(e.messages[0]!.mediaAssetId).toBeNull();
    expect(e.assets).toHaveLength(0);
    expect(e.leads).toHaveLength(1);
    expect(e.dispatches).toHaveLength(1);
    expect(ensureAssetAvailable).not.toHaveBeenCalled();
  });

  it("al devolver la IA: el mensaje entra y la conversación sigue con la persona", async () => {
    await previa({ aiEnabled: false, handoffAt: hora(SEG - 90_000), handoffReason: "cliente" });
    await inyectarFallo(["ia_vuelta", "INSERT"], PERSISTENTE);
    await entrante();
    const e = await estado();
    expect(e.messages).toHaveLength(1);
    expect(e.conv).toMatchObject({ unreadCount: 1, handoffReason: "cliente" });
    expect(e.dispatches).toHaveLength(0);
  });

  it("sin turno que correspondiera (agente apagado) no hay traspaso", async () => {
    await db().update(schema.agentProfile).set({ enabled: false })
      .where(eq(schema.agentProfile.organizationId, org));
    await inyectarFallo(["dispatch", "INSERT"], PERSISTENTE);
    await entrante();
    expect((await estado()).conv.handoffAt).toBeNull();
  });

  it("en el adjunto de un eco: el eco entra y la IA queda en pausa", async () => {
    await previa();
    await inyectarFallo(["media_asset", "INSERT"], PERSISTENTE);
    await echo();
    const e = await estado();
    expect(e.messages).toHaveLength(1);
    expect(e.assets).toHaveLength(0);
    expect(e.conv).toMatchObject({ aiEnabled: false, handoffReason: "manual_reply" });
  });

  it("en la pausa de un eco: lanza y no guarda nada sin pausa", async () => {
    await previa();
    await getSql().unsafe(
      `create or replace function falla_prueba() returns trigger language plpgsql as $$ begin if new.handoff_reason = 'manual_reply' then raise exception 'fallo inyectado'; end if; return new; end $$`
    );
    await getSql().unsafe(
      `create trigger falla_prueba before update on "conversation" for each row execute function falla_prueba()`
    );
    await expect(echo()).rejects.toThrow();
    expect((await estado()).messages).toHaveLength(0);
  });
});

describe("fallan el turno y también el traspaso", () => {
  it("el traspaso falla siempre: el mensaje queda visible y no leído", async () => {
    await getSql().unsafe(
      `create or replace function falla_prueba() returns trigger language plpgsql as $$ begin if tg_table_name = 'dispatch' then raise exception 'fallo inyectado'; elsif new.handoff_reason = 'error' then raise exception 'fallo inyectado'; end if; return new; end $$`
    );
    for (const [tabla, op] of [["dispatch", "insert"], ["conversation", "update"]]) {
      await getSql().unsafe(
        `create trigger falla_prueba before ${op} on "${tabla}" for each row execute function falla_prueba()`
      );
    }
    await entrante();
    const e = await estado();
    expect(e.messages).toHaveLength(1);
    expect(e.conv).toMatchObject({ unreadCount: 1, handoffAt: null });
    expect(e.dispatches).toHaveLength(0);
    expect(tipos()).toContain("message.new");
  });

  it("agent_profile ilegible: el mensaje queda visible y no leído", async () => {
    await getSql().unsafe(`alter table agent_profile rename column enabled to enabled_roto`);
    try {
      await entrante();
    } finally {
      await getSql().unsafe(`alter table agent_profile rename column enabled_roto to enabled`);
    }
    const e = await estado();
    expect(e.messages).toHaveLength(1);
    expect(e.conv.unreadCount).toBe(1);
    expect(e.dispatches).toHaveLength(0);
  });
});

describe("orden de created_at con ingestas solapadas", () => {
  it.each<[string, () => Promise<void>]>([
    ["entrante", () => entrante()],
    ["eco", () => echo()],
  ])("%s: quien esperó el bloqueo queda detrás de lo ya confirmado", async (_n, ingesta) => {
    const { id } = await previa();
    let espera!: Promise<void>;
    await getSql().begin(async (otra) => {
      await otra`select id from conversation where id = ${id} for no key update`;
      espera = ingesta();
      // Hasta que la ingesta, con su transacción ya abierta, espere el bloqueo.
      await vi.waitFor(async () => {
        const [fila] = await getSql()`select count(*)::int as n from pg_stat_activity
          where wait_event_type = 'Lock' and datname = current_database()`;
        expect(fila!.n).toBeGreaterThan(0);
      });
      await otra`insert into message (id, organization_id, conversation_id, direction, created_at)
        values (${`primero_${id}`}, ${org}, ${id}, 'in', clock_timestamp() at time zone 'UTC')`;
    });
    await espera;
    const filas = await db().select({ id: schema.message.id }).from(schema.message)
      .where(eq(schema.message.organizationId, org)).orderBy(schema.message.createdAt);
    expect(filas).toHaveLength(2);
    expect(filas[0]!.id).toBe(`primero_${id}`);
  });
});

describe("un fallo no detiene el resto del payload", () => {
  it("eco que falla y mensaje de cliente posterior: entra, y el reintento no duplica", async () => {
    const otro = `${phone}9`;
    const payload = {
      entry: [{ changes: [
        { field: "smb_message_echoes", value: {
          metadata: { phone_number_id: "pn" },
          message_echoes: [{ to: phone, id: `wamid.eco.${phone}`, timestamp: String(SEG), type: "text", text: { body: "va" } }],
        } },
        { field: "messages", value: {
          metadata: { phone_number_id: "pn" },
          messages: [{ from: otro, id: `wamid.${otro}`, timestamp: String(SEG), type: "text", text: { body: "hola" } }],
        } },
      ] }],
    };
    await previa();
    await getSql().unsafe(
      `create or replace function falla_prueba() returns trigger language plpgsql as $$ begin if new.handoff_reason = 'manual_reply' then raise exception 'fallo inyectado'; end if; return new; end $$`
    );
    await getSql().unsafe(
      `create trigger falla_prueba before update on "conversation" for each row execute function falla_prueba()`
    );
    await expect(procesarFuente("whatsapp", payload)).rejects.toThrow();
    const entrantes = async () => (await db().select().from(schema.message)
      .where(eq(schema.message.organizationId, org)));
    expect((await entrantes()).map((m) => m.direction)).toEqual(["in"]);

    await quitarFallo();
    await procesarFuente("whatsapp", payload);
    await procesarFuente("whatsapp", payload);
    expect((await entrantes()).map((m) => m.direction).sort()).toEqual(["in", "out"]);
    const convs = await db().select().from(schema.conversation)
      .where(eq(schema.conversation.organizationId, org));
    expect(convs.map((c) => c.unreadCount).sort()).toEqual([0, 1]);
    const turnos = await db().select().from(schema.dispatch)
      .where(eq(schema.dispatch.organizationId, org));
    expect(turnos).toHaveLength(1);
    expect(turnos[0]!.messageIds).toHaveLength(1);
  });
});

describe("reentrega de un mensaje completado", () => {
  it("no tiene ningún efecto, ni reabre ni levanta una pausa", async () => {
    await entrante();
    await db().update(schema.dispatch).set({ status: "entregado" }).where(eq(schema.dispatch.organizationId, org));
    await db().update(schema.conversation)
      .set({ unreadCount: 0, aiEnabled: false, handoffAt: hora(SEG - 90_000), handoffReason: "cliente" })
      .where(eq(schema.conversation.organizationId, org));
    const antes = await estado();
    h.publish.mockReset();
    await entrante();
    expect(await estado()).toEqual(antes);
    expect(h.publish).not.toHaveBeenCalled();
  });

  it("vale para un mensaje guardado antes de este cambio, sin efectos anotados", async () => {
    const { id } = await previa();
    await db().insert(schema.message).values({
      id: newId("message"), organizationId: org, conversationId: id,
      waMessageId: `wamid.${phone}`, direction: "in", status: "delivered",
    });
    const antes = await estado();
    await entrante();
    expect(await estado()).toEqual(antes);
  });
});

describe("entregas simultáneas", () => {
  it("el mismo wa_message_id a la vez no duplica efectos", async () => {
    await previa();
    await db().delete(schema.lead).where(eq(schema.lead.organizationId, org));
    await Promise.all(Array.from({ length: 6 }, () => entrante()));
    await completo();
  });

  it("muchas entregas a la vez no agotan el pool ni se bloquean", async () => {
    await Promise.all(Array.from({ length: 25 }, (_, i) => {
      const tel = `${phone}${i % 5}`;
      return entrante({
        identity: { identity: tel, phone: tel, waUserId: null, profileName: null },
        waMessageId: `lote.${phone}.${i}`,
      });
    }));
    const e = await estado();
    expect(e.messages).toHaveLength(25);
    expect(e.assets).toHaveLength(25);
    expect(e.dispatches).toHaveLength(5);
  });
});

describe("lo que no abre turno", () => {
  it.each<[string, () => Promise<unknown>]>([
    ["despertar: false", async () => {}],
    ["IA pausada", () => previa({ aiEnabled: false })],
    ["traspaso reciente", () => previa({ aiEnabled: false, handoffAt: new Date(), handoffReason: "cliente" })],
    ["agente apagado", () => db().update(schema.agentProfile).set({ enabled: false }).where(eq(schema.agentProfile.organizationId, org))],
  ])("%s: se guarda en la bandeja sin despacho", async (nombre, preparar) => {
    await preparar();
    await entrante(nombre === "despertar: false" ? { despertar: false } : {});
    const e = await estado();
    expect(e.messages).toHaveLength(1);
    expect(e.conv.unreadCount).toBe(1);
    expect(e.dispatches).toHaveLength(0);
  });

  it("una conversación de prueba no recibe el entrante real", async () => {
    const { id } = await previa({ isTest: true });
    await entrante();
    const [sandbox] = await db().select().from(schema.message).where(and(
      eq(schema.message.organizationId, org), eq(schema.message.conversationId, id),
    ));
    expect(sandbox).toBeUndefined();
  });

  it("025: con el despacho en vuelo, el id queda anotado una sola vez", async () => {
    await entrante({ waMessageId: `previo.${phone}`, type: "text", text: "hola", media: null });
    await db().update(schema.dispatch).set({ status: "en_vuelo" }).where(eq(schema.dispatch.organizationId, org));
    await fallarYReintentar(["dispatch", "UPDATE"], () => entrante());
    const e = await estado();
    expect(e.dispatches).toHaveLength(1);
    expect(e.dispatches[0]!.messageIds).toHaveLength(2);
    expect(new Set(e.dispatches[0]!.messageIds)).toEqual(new Set(e.messages.map((m) => m.id)));
  });
});

describe("un reintento tardío no retrocede fechas", () => {
  it("conserva la última entrada, el último mensaje y la actividad más nuevos", async () => {
    await entrante({ waMessageId: `nuevo.${phone}`, type: "text", text: "nuevo", media: null, timestamp: String(SEG + 100) });
    await entrante();
    const e = await estado();
    expect(e.conv.lastInboundAt).toEqual(hora(SEG + 100));
    expect(e.conv.lastMessageAt).toEqual(hora(SEG + 100));
    expect(e.leads[0]!.lastActivityAt).toEqual(hora(SEG + 100));
    await echo(`viejo.${phone}`, SEG - 100);
    expect((await estado()).conv.lastMessageAt).toEqual(hora(SEG + 100));
  });
});

describe("eco manual", () => {
  it.each<[string, Fallo]>([
    ["registrar el adjunto", ["media_asset", "INSERT"]],
    ["ligar el adjunto", ["message", "UPDATE"]],
    ["actualizar la conversación", ["conversation", "UPDATE"]],
  ])("falla al %s: lanza, y el reintento pausa la IA una sola vez", async (_nombre, fallo) => {
    await previa();
    await inyectarFallo(fallo);
    await expect(echo()).rejects.toThrow();
    await quitarFallo();
    await echo();
    const e = await estado();
    expect(e.messages).toHaveLength(1);
    expect(e.assets).toHaveLength(1);
    expect(e.messages[0]!.mediaAssetId).toBe(e.assets[0]!.id);
    expect(e.conv).toMatchObject({ aiEnabled: false, handoffReason: "manual_reply", unreadCount: 0 });
    expect(e.conv.lastTeamOutAt).toEqual(hora());
    expect(e.conv.lastInboundAt).toBeNull();
    expect(e.conv.lastMessageAt).toEqual(hora());
  });

  it("un eco repetido no vuelve a pausar lo que ya se reanudó", async () => {
    await previa();
    await echo();
    await db().update(schema.conversation)
      .set({ aiEnabled: true, handoffAt: null, handoffReason: null })
      .where(eq(schema.conversation.organizationId, org));
    const antes = await estado();
    await echo();
    expect(await estado()).toEqual(antes);
  });
});
