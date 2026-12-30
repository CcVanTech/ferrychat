import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

/**
 * 137 — Las peticiones que llevan la llave de IA no siguen redirecciones. El
 * proveedor falso redirige dentro del mismo origen, que es donde `fetch` sí
 * reenviaría `Authorization`.
 */
vi.mock("@/server/agent/estado", () => ({ moduloAgenteActivado: async () => true }));
vi.mock("@/server/ai/credentials", () => ({
  getAiCredentialSecret: async () => null,
  getAiCredentialPublic: async () => null,
  marcarEstadoPorRespuesta: async () => false,
}));

let servidor: Server;
let base: string;
let estado = 307;
let conLocation = true;
let pedidas: string[] = [];
let filtradas: (string | undefined)[] = [];

beforeAll(async () => {
  servidor = createServer((req, res) => {
    pedidas.push(req.url ?? "");
    if (req.url?.startsWith("/v1/")) {
      const cabeceras = { "content-type": "application/json", ...(conLocation ? { location: "/destino" } : {}) };
      return void res.writeHead(estado, cabeceras).end(estado === 304 ? undefined : '{"opciones":[]}');
    }
    filtradas.push(req.headers.authorization);
    res.writeHead(200, { "content-type": "application/json" }).end('{"choices":[{"message":{"content":"{}"}}],"data":[]}');
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  vi.stubEnv("OPENROUTER_BASE_URL", base);
  vi.stubEnv("OPENROUTER_API_TOKEN", "sk-or-qa-secreto-1234");
  vi.stubEnv("OPENROUTER_MODEL", "m");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((r) => servidor.close(r));
});
beforeEach(() => {
  pedidas = [];
  filtradas = [];
  conLocation = true;
});

describe.each([301, 302, 303, 307, 308])("redirección %i del proveedor", (codigo) => {
  beforeEach(() => {
    estado = codigo;
  });
  const sinSeguirla = (veces = 1) => {
    expect(filtradas).toEqual([]);
    expect(pedidas).toHaveLength(veces);
    expect(pedidas).not.toContain("/destino");
  };

  it("probar conexión y traer modelos lo dicen y no la siguen", async () => {
    const { probeProvider, listModels } = await import("@/lib/ai/probe");
    for (const r of [
      await probeProvider({ baseUrl: base, model: "m", token: "sk-qa-1234" }),
      await listModels({ baseUrl: base, token: "sk-qa-1234" }),
    ]) {
      expect(r).toMatchObject({ ok: false, code: "bad_url", message: expect.stringContaining("redirección") });
    }
    sinSeguirla(2);
  });

  it("el adaptador no la sigue ni reintenta", async () => {
    const { chatJson } = await import("@/lib/ai");
    const r = await chatJson(z.object({}), [{ role: "user", content: "hola" }]);
    expect(r).toMatchObject({ ok: false, error: "provider_error", detail: expect.stringContaining("redirección") });
    sinSeguirla();
  });

  it("el proxy del cerebro tampoco, con y sin streaming", async () => {
    const { pensarPorElCerebro } = await import("@/server/bot/llm-proxy");
    for (const stream of [false, true]) {
      const r = await pensarPorElCerebro({
        organizationId: "org_1", ruta: "chat/completions", contentType: "application/json",
        cuerpoCrudo: JSON.stringify({ model: "m", messages: [], stream }),
      });
      expect(r).toMatchObject({ ok: false, status: 502, code: "direccion_del_proveedor" });
    }
    sinSeguirla(2);
  });
});

/** Lo que `fetch` no seguiría: se entrega como respuesta, sin convertirlo en error propio. */
describe.each([
  [300, false], [300, true], [301, false], [302, false], [307, false], [308, false], [304, true], [305, true],
])("%i (Location: %s) no es una redirección", (codigo, location) => {
  beforeEach(() => {
    estado = codigo;
    conLocation = location;
  });

  it("el proxy lo pasa con su código y su cuerpo, también por la ruta HTTP", async () => {
    const { pensarPorElCerebro } = await import("@/server/bot/llm-proxy");
    const r = await pensarPorElCerebro({
      organizationId: "org_1", ruta: "chat/completions", contentType: "application/json", cuerpoCrudo: "{}",
    });
    expect(r).toMatchObject({ ok: true, status: codigo, cuerpo: codigo === 304 ? "" : '{"opciones":[]}' });
    expect(pedidas).toEqual(["/v1/chat/completions"]);
  });

  it("la sonda lo cuenta como un fallo del proveedor, no como dirección", async () => {
    const { probeProvider } = await import("@/lib/ai/probe");
    expect(await probeProvider({ baseUrl: base, model: "m", token: "sk-qa-1234" }))
      .toMatchObject({ ok: false, code: "provider_error", httpStatus: codigo });
    expect(filtradas).toEqual([]);
  });
});
