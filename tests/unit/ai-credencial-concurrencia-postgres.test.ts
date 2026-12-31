import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { crearBdEfimera, type BdEfimera } from "./aux-bd-efimera";

/**
 * 137 — Dos escritores de la credencial de IA a la vez, con conexiones reales:
 * nadie cambia el destino de una llave por una carrera y no hay interbloqueo.
 */
const SERVIDOR = process.env.POSTGRES_PRUEBAS_URL;
if (SERVIDOR) {
  Object.assign(process.env, {
    APP_BASE_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "ia-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"), META_WEBHOOK_VERIFY_TOKEN: "ia-test-token",
  });
}
vi.mock("@/server/mcp/vigencia", () => ({ sigueVigente: async () => true }));

describe.skipIf(!SERVIDOR)("escrituras concurrentes de la credencial de IA", () => {
  let bd: BdEfimera | undefined;
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  let ia: typeof import("@/server/ai/credentials");
  let otra: ReturnType<typeof postgres>;
  let mirona: ReturnType<typeof postgres>;
  let org: string;
  let usr: string;

  beforeAll(async () => {
    bd = await crearBdEfimera(SERVIDOR!);
    const base = await import("@/lib/db");
    db = base.getDb();
    schema = base.schema;
    ia = await import("@/server/ai/credentials");
    otra = postgres(bd.url, { max: 1, onnotice: () => {} });
    mirona = postgres(bd.url, { max: 1, onnotice: () => {} });
  }, 90_000);
  afterAll(async () => {
    await otra?.end({ timeout: 2 });
    await mirona?.end({ timeout: 2 });
    await bd?.borrar();
  });
  beforeEach(async () => {
    org = `org_${randomUUID()}`;
    usr = `usr_${randomUUID()}`;
    await db.insert(schema.organization).values({ id: org, name: "QA" });
    await db.insert(schema.user).values({ id: usr, name: "Dueña", email: `${usr}@qa.test` });
  });

  const bloqueadas = async () => {
    const [f] = await mirona<{ n: number }[]>`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
    return f!.n;
  };
  async function hasta(condicion: () => boolean | Promise<boolean>) {
    for (let i = 0; i < 500; i++) {
      if (await condicion()) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("no se llegó al punto de cruce");
  }
  const seguir = <T>(p: Promise<T>) => {
    const s = { listo: false, fin: p.then((valor) => ({ valor, error: undefined as unknown }), (error: unknown) => ({ valor: undefined, error })) };
    void s.fin.then(() => (s.listo = true));
    return s;
  };
  const fila = async () =>
    (await db.select().from(schema.aiCredentials).where(eq(schema.aiCredentials.organizationId, org)))[0];
  const constancia = () => ({
    organizationId: org, actor: { tipo: "sesion" as const, id: usr }, accion: "ajustes.cambiados" as const,
  });
  const destino = { organizationId: "", provider: "openai_compatible" as const, baseUrl: "https://propio.test" };

  it("sin fila, guardar sin llave no alcanza a la que otro crea en medio", async () => {
    let a!: ReturnType<typeof seguir>;
    await otra.begin(async (sql) => {
      // SHARE deja pasar el SELECT … FOR UPDATE y detiene cualquier UPDATE.
      await sql`lock table ai_credentials in share mode`;
      a = seguir(ia.saveAiCredential({ ...destino, organizationId: org, model: "nuevo" }, constancia()));
      await hasta(async () => a.listo || (await bloqueadas()) > 0);
      await sql`insert into ai_credentials (id, organization_id, provider, base_url, model, token_cipher, token_iv, token_tag, token_last4)
        values (${`aic_${randomUUID()}`}, ${org}, 'openai_compatible', 'https://ajeno.test', 'ajeno', 'c', 'i', 't', '0000')`;
    });
    expect((await a.fin).error).toMatchObject({ code: "sin_token" });
    expect(await fila()).toMatchObject({ baseUrl: "https://ajeno.test", model: "ajeno" });
  });

  it.each([["con llave", "sk-or-ajustes-1234"], ["sin llave", undefined]])(
    "Ajustes (%s) y una aprobación del MCP se cruzan sin interbloqueo",
    async (_caso, token) => {
      const base = { organizationId: org, provider: "openrouter" as const, baseUrl: "https://openrouter.ai/api" };
      await ia.saveAiCredential({ ...base, model: "inicial", token: "sk-or-inicial-1234" });
      const m = await import("@/server/mcp/confirmacion");
      const entrada = {
        origen: {
          organizationId: org, userId: usr, credencial: { tipo: "llave" as const, id: "ak_1" },
          alcance: "configure" as const, method: "PUT", path: "/api/v1/ai", moduloIa: true,
        },
        solicitante: "Llave", herramienta: "save_ai_key", titulo: "Guardar la llave",
        llamada: {
          handler: async () => new Response(), method: "PUT" as const, path: "/api/v1/ai",
          body: { provider: "openrouter", model: "mcp", token: "sk-or-mcp-1234567" },
        },
      };
      const pedida = await m.resolverConfirmacion(entrada);
      if (pedida.estado !== "pendiente") throw new Error(pedida.estado);
      const vista = await m.vistaDe((await m.solicitudDe(pedida.id, org, usr))!);
      await m.decidir(pedida.id, org, usr, true, vista.version);
      const aprobada = await m.resolverConfirmacion(entrada);
      if (aprobada.estado !== "aprobada") throw new Error(aprobada.estado);

      let ajustes!: ReturnType<typeof seguir>;
      let mcp!: ReturnType<typeof seguir>;
      await otra.begin(async (sql) => {
        // Ajustes escribe la credencial y queda parado antes de anotar la auditoría.
        await sql`lock table authorization_audit in share mode`;
        ajustes = seguir(ia.saveAiCredential({ ...base, model: "ajustes", token }, constancia()));
        await hasta(async () => (await bloqueadas()) === 1);
        mcp = seguir(ia.saveAiCredential(
          { ...base, model: "mcp", token: "sk-or-mcp-1234567" }, constancia(), aprobada.precondicion,
        ));
        await hasta(async () => (await bloqueadas()) === 2);
      });
      expect((await ajustes.fin).error).toBeUndefined();
      // Lo aprobado ya no es lo que hay: se niega por eso, no por un interbloqueo.
      expect((await mcp.fin).error).toMatchObject({ name: "PrecondicionIncumplida" });
      expect(await fila()).toMatchObject({ model: "ajustes" });
    },
  );
});
