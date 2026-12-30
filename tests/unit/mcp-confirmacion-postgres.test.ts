import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBdEfimera, type BdEfimera } from "./aux-bd-efimera";

/**
 * 137 — El MCP de verdad contra Postgres: la aprobación se revalida dentro de
 * la transacción que escribe, con las filas tomadas, y la vigencia de la
 * credencial se pregunta antes de enseñar o decidir. Crea su propia base en ese
 * servidor, la migra y la borra al terminar.
 *
 *   POSTGRES_PRUEBAS_URL=postgres://…@localhost:5432/postgres pnpm vitest run mcp-confirmacion-postgres
 */
const SERVIDOR = process.env.POSTGRES_PRUEBAS_URL;
if (SERVIDOR) {
  Object.assign(process.env, {
    APP_BASE_URL: "http://localhost:3000", API_V1: "on", AGENTE_IA: "on",
    BETTER_AUTH_SECRET: "mcp-test-secret-123456789", ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "mcp-test",
  });
}

describe.skipIf(!SERVIDOR)("confirmación del MCP en Postgres", () => {
  const org = `org_${randomUUID()}`;
  const user = `usr_${randomUUID()}`;
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  let llave: { id: string; valor: string };

  const id = (p: string) => `${p}_${randomUUID().replaceAll("-", "")}`;

  let bd: BdEfimera | undefined;
  beforeAll(async () => {
    bd = await crearBdEfimera(SERVIDOR!);
    const m = await import("@/lib/db");
    db = m.getDb();
    schema = m.schema;
    await db.insert(schema.organization).values({ id: org, name: "Negocio QA" });
    await db.insert(schema.user).values({ id: user, name: "Dueña", email: `${user}@qa.test` });
    await db.insert(schema.member).values({ id: id("mem"), organizationId: org, userId: user, role: "owner" });
    await db.insert(schema.agentModule).values({ organizationId: org, commercialEnabled: true, activated: true });
    await db.insert(schema.agentProfile).values({ id: id("agp"), organizationId: org, instructions: "originales" });
    const { crearLlave } = await import("@/server/api-v1/llaves");
    const r = await crearLlave({ organizationId: org, userId: user, name: "claude", scopes: ["configure"], channel: "mcp" });
    if ("error" in r) throw new Error(r.error);
    llave = { id: r.llave.id, valor: r.valor };
  }, 90_000);
  afterAll(async () => {
    await bd?.borrar();
  });

  async function llamar(name: string, args: Record<string, unknown>) {
    const { resetRateLimit } = await import("@/lib/rate-limit");
    const { responderMcp } = await import("@/server/mcp/servidor");
    resetRateLimit();
    const res = await responderMcp(new Request("http://localhost:3000/api/v1/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${llave.valor}`, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }));
    const cuerpo = await res.json();
    return (cuerpo.result?.content?.[0]?.text ?? JSON.stringify(cuerpo)) as string;
  }
  const enlaceDe = (texto: string) => /confirmar\/([A-Za-z0-9_-]+)/.exec(texto)?.[1] ?? "";

  /** Pide la acción y la aprueba como la dueña, sobre lo que la pantalla enseña. */
  async function aprobada(name: string, args: Record<string, unknown>) {
    const { consultar, decidir } = await import("@/server/mcp/confirmacion");
    const texto = await llamar(name, args);
    expect(texto, name).toContain("confirmation_required");
    const s = enlaceDe(texto);
    const c = await consultar(s, org, user);
    if (!c?.acceso || !c.vista) throw new Error("sin vista");
    expect((await decidir(s, org, user, true, c.vista.version)).resultado).toBe("aprobada");
    return c.vista.detalle;
  }

  /**
   * Otra transacción hace `cambio` y NO confirma hasta que la mutación aprobada
   * esté esperando su bloqueo: el cruce ocurre siempre, sin esperas a ojo.
   */
  async function cruzada(cambio: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<unknown>, mutar: () => Promise<string>) {
    let soltar!: () => void;
    let hecho!: () => void;
    const puedeConfirmar = new Promise<void>((r) => (soltar = r));
    const cambiado = new Promise<void>((r) => (hecho = r));
    const otra = db.transaction(async (tx) => {
      await cambio(tx);
      hecho();
      await puedeConfirmar;
    });
    await cambiado;
    const resultado = mutar();
    let bloqueada = false;
    for (let i = 0; i < 400 && !bloqueada; i++) {
      const [f] = await db.execute<{ n: number }>(sql`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`);
      bloqueada = Number(f?.n) > 0;
      if (!bloqueada) await new Promise((r) => setTimeout(r, 10));
    }
    soltar();
    await otra;
    expect(bloqueada, "la mutación debía esperar al bloqueo").toBe(true);
    return resultado;
  }

  const nuevaRapida = async () => {
    const q = id("qr");
    await db.insert(schema.quickReply).values({ id: q, organizationId: org, atajo: q.slice(-10), texto: "hola" });
    return q;
  };
  async function etapaConTarjetas(n: number) {
    const [origen, destino] = [id("st"), id("st")];
    await db.insert(schema.pipelineStage).values([
      { id: origen, organizationId: org, name: "Sale", position: 0 },
      { id: destino, organizationId: org, name: "Llega", position: 1 },
    ]);
    const tarjeta = async (tx: Pick<typeof db, "insert"> = db) => {
      const c = id("ct");
      const l = id("ld");
      await tx.insert(schema.contact).values({ id: c, organizationId: org, name: "Ana", waIdentity: c });
      await tx.insert(schema.lead).values({ id: l, organizationId: org, contactId: c, stageId: origen });
      return l;
    };
    for (let i = 0; i < n; i++) await tarjeta();
    return { origen, destino, tarjeta };
  }
  const en = async (stageId: string) =>
    (await db.select().from(schema.lead).where(eq(schema.lead.stageId, stageId))).length;

  it("sin cambios, las seis acciones se ejecutan", async () => {
    const q = await nuevaRapida();
    await aprobada("delete_quick_reply", { quickReplyId: q });
    expect(await llamar("delete_quick_reply", { quickReplyId: q })).not.toContain("error");
    expect(await db.select().from(schema.quickReply).where(eq(schema.quickReply.id, q))).toHaveLength(0);

    const k = id("kb");
    await db.insert(schema.kbEntry).values({ id: k, organizationId: org, kind: "block", content: "dato" });
    await aprobada("delete_knowledge", { entryId: k });
    expect(await llamar("delete_knowledge", { entryId: k })).toContain('"deleted":true');

    const e = await etapaConTarjetas(2);
    const args = { stageId: e.origen, moveToStageId: e.destino };
    expect(await aprobada("delete_pipeline_stage", args)).toContainEqual({ etiqueta: "Tarjetas que se mueven", valor: "2" });
    expect(await llamar("delete_pipeline_stage", args)).toContain('"movedLeads":2');
    expect(await en(e.destino)).toBe(2);

    const detalle = await aprobada("load_role", { role: "calificador" });
    expect(detalle.map((d) => d.etiqueta)).toEqual(expect.arrayContaining(["Rol (ahora)", "Herramientas (ahora)", "Herramientas (quedarán)"]));
    expect(await llamar("load_role", { role: "calificador" })).toContain('"ok":true');

    await aprobada("update_agent_config", { instructions: "nuevas", name: "Ana" });
    expect(await llamar("update_agent_config", { instructions: "nuevas", name: "Ana" })).toContain('"ok":true');

    for (const model of ["uno", "dos"]) {
      const a = { provider: "openrouter", model, token: `sk-or-qa-${model}-1234` };
      await aprobada("save_ai_key", a);
      expect(await llamar("save_ai_key", a)).toContain(`"${model}"`);
    }
  });

  it("una tarjeta que entra mientras se borra la etapa: no se mueve ni se borra nada", async () => {
    const e = await etapaConTarjetas(1);
    const args = { stageId: e.origen, moveToStageId: e.destino };
    await aprobada("delete_pipeline_stage", args);
    const texto = await cruzada((tx) => e.tarjeta(tx), () => llamar("delete_pipeline_stage", args));
    expect(texto).toContain("confirmation_required");
    expect(await en(e.origen)).toBe(2);
    expect(await en(e.destino)).toBe(0);
  });

  it("una respuesta editada a la vez no se borra", async () => {
    const q = await nuevaRapida();
    await aprobada("delete_quick_reply", { quickReplyId: q });
    const texto = await cruzada(
      (tx) => tx.update(schema.quickReply).set({ texto: "otro" }).where(eq(schema.quickReply.id, q)),
      () => llamar("delete_quick_reply", { quickReplyId: q }),
    );
    expect(texto).toContain("confirmation_required");
    expect(await db.select().from(schema.quickReply).where(eq(schema.quickReply.id, q))).toHaveLength(1);
  });

  it("si cambian las herramientas del agente a la vez, el rol no las pisa", async () => {
    await aprobada("load_role", { role: "calificador" });
    const texto = await cruzada(
      (tx) => tx.update(schema.agentProfile).set({ tools: ["escalar"] }).where(eq(schema.agentProfile.organizationId, org)),
      () => llamar("load_role", { role: "calificador" }),
    );
    expect(texto).toContain("confirmation_required");
    const [p] = await db.select().from(schema.agentProfile).where(eq(schema.agentProfile.organizationId, org));
    expect(p!.tools).toEqual(["escalar"]);
  });

  it("la primera llave de IA guardada a la vez por otro no se pisa", async () => {
    await db.delete(schema.aiCredentials).where(eq(schema.aiCredentials.organizationId, org));
    const a = { provider: "openrouter", model: "mio", token: "sk-or-qa-mio-1234" };
    await aprobada("save_ai_key", a);
    const { bloquearCredencialIa } = await import("@/server/ai/credentials");
    const texto = await cruzada(
      // Como cualquier escritor de la credencial: primero su bloqueo.
      async (tx) => {
        await bloquearCredencialIa(tx, org);
        await tx.insert(schema.aiCredentials).values({
          id: id("aic"), organizationId: org, baseUrl: "https://x", model: "ajeno",
          tokenCipher: "c", tokenIv: "i", tokenTag: "t", tokenLast4: "0000",
        });
      },
      () => llamar("save_ai_key", a),
    );
    expect(texto).toContain("confirmation_required");
    const [fila] = await db.select().from(schema.aiCredentials).where(eq(schema.aiCredentials.organizationId, org));
    expect(fila!.model).toBe("ajeno");
  });

  it("cambiar el destino de la IA sin llave se rechaza sin pedir aprobación", async () => {
    await db.delete(schema.aiCredentials).where(eq(schema.aiCredentials.organizationId, org));
    await db.insert(schema.aiCredentials).values({
      id: id("aic"), organizationId: org, provider: "openai_compatible", baseUrl: "https://propio.test", model: "m",
      tokenCipher: "c", tokenIv: "i", tokenTag: "t", tokenLast4: "0000",
    });
    const antes = (await db.select().from(schema.mcpConfirmation)).length;
    const texto = await llamar("save_ai_key", { provider: "openai_compatible", model: "m", baseUrl: "https://atacante.test" });
    expect(texto).toContain("llave_requerida");
    expect((await db.select().from(schema.mcpConfirmation)).length).toBe(antes);
  });

  it("degradada o revocada, la solicitud ni se enseña ni se decide", async () => {
    const { consultar, decidir } = await import("@/server/mcp/confirmacion");
    const s = enlaceDe(await llamar("delete_quick_reply", { quickReplyId: await nuevaRapida() }));
    const cerrada = async () => {
      expect(await consultar(s, org, user)).toEqual({ acceso: false });
      expect((await decidir(s, org, user, true, "x")).resultado).toBe("sin_acceso");
    };
    const rol = (role: string) => db.update(schema.member).set({ role }).where(eq(schema.member.userId, user));
    await rol("member");
    await cerrada();
    await rol("owner");
    expect((await consultar(s, org, user))?.acceso).toBe(true);

    process.env.AGENTE_IA = "off";
    expect((await consultar(s, org, user))?.acceso).toBe(true); // las respuestas rápidas no son del módulo de IA
    process.env.API_V1 = "off";
    await cerrada();
    Object.assign(process.env, { API_V1: "on", AGENTE_IA: "on" });

    await db.update(schema.apiKey).set({ revokedAt: new Date() }).where(eq(schema.apiKey.id, llave.id));
    await cerrada();
  });
  // Cada caso recorre el MCP contra una base real: con la máquina cargada pasa de 5 s.
}, 30_000);
