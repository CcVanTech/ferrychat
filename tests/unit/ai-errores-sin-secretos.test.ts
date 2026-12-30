import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

/**
 * 142 — Un proveedor que devuelve en su error lo que se le pidió (la URL
 * heredada con secretos y la llave): nada de eso llega a Ajustes, al detalle
 * que se guarda, al motivo de pausa ni al log. Marcadores sintéticos.
 */
const URL_MARCA = "MARCA-URL-HEREDADA-7f3a";
const LLAVE = "sk-MARCA-LLAVE-9c1d-1234";
const MARCAS = [URL_MARCA, "MARCA-LLAVE"];

const pausas = vi.hoisted(() => [] as unknown[][]);
const fila = vi.hoisted(() => ({ baseUrl: "" }));
vi.mock("@/server/agent/estado", () => ({ moduloAgenteActivado: async () => true }));
vi.mock("@/server/ai/credentials", () => ({
  AiCredentialError: class extends Error {},
  getAiCredentialPublic: async () => null,
  getAiCredentialSecret: async () => ({ provider: "openai_compatible", baseUrl: fila.baseUrl, model: "m", token: LLAVE, status: "active", tokenLast4: "1234", statusChangedAt: null }),
  marcarEstadoPorRespuesta: async (...args: unknown[]) => {
    pausas.push(args);
    return false;
  },
}));

let servidor: Server;
let base: string;
let modo: { estado: number; forma: "error" | "texto" | "contenido" | "esquema" } = { estado: 401, forma: "error" };
const salidas: string[] = [];

beforeAll(async () => {
  servidor = createServer((req, res) => {
    const eco = `${req.url} ${req.headers.authorization}`;
    res.writeHead(modo.estado, { "content-type": "application/json" });
    if (modo.forma === "texto") return void res.end(`${eco} no es json`);
    if (modo.forma === "contenido") return void res.end(JSON.stringify({ choices: [{ message: { content: eco } }] }));
    if (modo.forma === "esquema") return void res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ tipo: eco }) } }] }));
    res.end(JSON.stringify({ error: { message: `model ${eco}` } }));
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  fila.baseUrl = `${base}/api?key=${URL_MARCA}`;
});
afterAll(async () => {
  await new Promise((r) => servidor.close(r));
});
beforeEach(() => {
  pausas.length = 0;
  salidas.length = 0;
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void salidas.push(a.map(String).join(" ")));
  }
});

const limpio = (algo: unknown) => {
  const texto = JSON.stringify([algo, salidas, pausas]);
  for (const marca of MARCAS) expect(texto).not.toContain(marca);
};

describe.each([400, 401, 402, 404, 429, 500])("el proveedor responde %i repitiendo lo que recibió", (estado) => {
  beforeEach(() => {
    modo = { estado, forma: "error" };
  });

  it("probar conexión y traer modelos con la llave guardada", async () => {
    const { probeProvider, listModels } = await import("@/lib/ai/probe");
    const { llaveParaProbar } = await import("@/server/ai/settings");
    // Lo que manda la pantalla es la dirección saneada; se llama a la guardada.
    const llave = await llaveParaProbar("org_1", undefined, { provider: "openai_compatible", baseUrl: `${base}/api` });
    expect(llave!.baseUrl).toBe(fila.baseUrl);
    const resultados = [
      await probeProvider({ baseUrl: llave!.baseUrl, model: "m", token: llave!.token }),
      await listModels({ baseUrl: llave!.baseUrl, token: llave!.token }),
    ];
    for (const r of resultados) expect(r.ok).toBe(false);
    limpio(resultados);
  });

  it("el adaptador: el detalle que se guarda no trae nada suyo", async () => {
    const { chatJson } = await import("@/lib/ai");
    const r = await chatJson(z.object({}), [{ role: "user", content: "hola" }], { organizationId: "org_1" });
    expect(r).toMatchObject({ ok: false, detail: expect.stringContaining(String(estado)) });
    limpio(r);
  });

  it("el proxy pausa solo con el código (el cuerpo, al cerebro, sigue tal cual)", async () => {
    const { pensarPorElCerebro } = await import("@/server/bot/llm-proxy");
    const r = await pensarPorElCerebro({ organizationId: "org_1", ruta: "chat/completions", contentType: null, cuerpoCrudo: "{}" });
    expect(r).toMatchObject({ ok: true, status: estado });
    expect(pausas).toEqual([["org_1", estado]]);
    limpio(null);
  });
});

it.each([
  ["texto", "no es JSON"], ["contenido", "sin JSON extraíble"], ["esquema", "no cumple el esquema"],
] as const)("un 200 con %s tampoco deja su texto en el detalle", async (forma, motivo) => {
  modo = { estado: 200, forma };
  const { chatJson } = await import("@/lib/ai");
  const r = await chatJson(z.object({ tipo: z.enum(["a", "b"]) }), [{ role: "user", content: "hola" }], { organizationId: "org_1" });
  expect(r).toMatchObject({ ok: false, detail: expect.stringContaining(motivo) });
  limpio(r);
}, 20_000);

it("un motivo guardado antes con texto del proveedor se enseña saneado", async () => {
  const { credencialVista } = await import("@/server/ai/settings");
  const vista = credencialVista({
    provider: "openai_compatible", baseUrl: fila.baseUrl, model: "m", tokenLast4: "1234",
    status: "paused_invalid_token", statusReason: `proveedor respondió 401: ${URL_MARCA} ${LLAVE}`,
    statusChangedAt: null, updatedAt: new Date(),
  });
  expect(vista!.motivo).toBe("El proveedor rechazó la llave (401)");
  limpio(vista);
});
