import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

/** 137 — La app acredita sus destinos EFECTIVOS sin enseñar ninguno y sin llamarlos. */
const st = vi.hoisted(() => ({ guardada: null as null | { baseUrl: string } }));
vi.mock("@/server/bot/auth", () => ({ resolveInstanceOrg: async () => "org_1" }));
vi.mock("@/server/ai/credentials", () => ({
  getAiCredentialPublic: async () => st.guardada,
  getAiCredentialSecret: async () => null,
}));

const BASE = "http://127.0.0.1:4100";
const GRAPH = `${BASE}/api/dev/wa-mock/graph`;
const IA = `${BASE}/api/dev/ai-mock`;
const BIEN = {
  WA_MOCK_ENABLED: "true", NODE_ENV: "test", APP_BASE_URL: BASE, META_GRAPH_BASE_URL: GRAPH, IG_GRAPH_BASE_URL: GRAPH,
  OPENROUTER_BASE_URL: IA, OPENROUTER_API_TOKEN: "sk-secreto", DATABASE_URL: "postgres://nadie@127.0.0.1:1/nada",
  BETTER_AUTH_SECRET: "secreto-solo-de-pruebas", ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
  META_WEBHOOK_VERIFY_TOKEN: "verificacion",
};

async function pedir(env: Record<string, string | undefined> = {}, base = BASE) {
  vi.resetModules(); // `getEnv()` guarda lo primero que leyó.
  for (const [k, v] of Object.entries({ ...BIEN, ...env })) vi.stubEnv(k, v as string);
  const { GET } = await import("@/app/api/dev/destinos/route");
  const res = await GET(new Request(`${BASE}/api/dev/destinos?base=${encodeURIComponent(base)}`));
  return { status: res.status, texto: await res.text() };
}
const veredicto = async (...a: Parameters<typeof pedir>) => JSON.parse((await pedir(...a)).texto);

let salidas: MockInstance<typeof fetch>;
beforeEach(() => {
  st.guardada = null;
  salidas = vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  expect(salidas).not.toHaveBeenCalled();
  salidas.mockRestore();
  vi.unstubAllEnvs();
});

describe("/api/dev/destinos", () => {
  it("todo en los mocks de la corrida: sí, y nada más que sí o no", async () => {
    const r = await pedir();
    expect(JSON.parse(r.texto)).toEqual({ meta: true, instagram: true, ia: true });
    expect(r.texto).not.toMatch(/http|sk-|postgres/);
    st.guardada = { baseUrl: IA };
    expect((await veredicto()).ia).toBe(true);
  });

  it("mocks encendidos pero algún destino es otro: no", async () => {
    expect((await veredicto({ META_GRAPH_BASE_URL: "https://graph.facebook.com" })).meta).toBe(false);
    expect((await veredicto({ META_GRAPH_BASE_URL: undefined })).meta).toBe(false);
    expect((await veredicto({ IG_GRAPH_BASE_URL: undefined })).instagram).toBe(false);
    expect((await veredicto({ OPENROUTER_BASE_URL: "https://openrouter.ai/api" })).ia).toBe(false);
    // Otro mock local, pero no el de esta corrida.
    expect((await veredicto({ OPENROUTER_BASE_URL: "http://127.0.0.1:9/api/dev/ai-mock" })).ia).toBe(false);
    // La credencial guardada manda sobre el entorno.
    st.guardada = { baseUrl: "https://openrouter.ai/api" };
    expect((await veredicto()).ia).toBe(false);
  });

  it("una base que no es local no se compara", async () => {
    expect(await veredicto({}, "https://crm.ejemplo.com")).toEqual({ meta: false, instagram: false, ia: false });
  });

  it("sin mocks o en producción no existe", async () => {
    for (const env of [{ WA_MOCK_ENABLED: "false" }, { NODE_ENV: "production" }]) {
      expect(await pedir(env)).toEqual({ status: 404, texto: "" });
    }
  });
});
