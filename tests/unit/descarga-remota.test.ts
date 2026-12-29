import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { descargarAdjuntoRemoto } from "@/server/inbox/descarga-remota";

/**
 * 074 — SSRF: la descarga real revalida CADA salto de una redirección. Un
 * servidor local hace de origen permitido (el del simulador) y redirige; el
 * destino existe y contestaría, así que si se siguiera el salto se notaría.
 */
let servidor: Server;
let puerto: number;
let pedidas: string[] = [];

beforeAll(async () => {
  servidor = createServer((req, res) => {
    pedidas.push(`${req.headers.host}${req.url}`);
    const a = new URL(req.url!, "http://x").searchParams.get("a");
    if (a) return void res.writeHead(302, { location: a }).end();
    res.writeHead(200, { "content-type": "image/png" }).end("png");
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  puerto = (servidor.address() as AddressInfo).port;
});
afterAll(() => {
  vi.unstubAllEnvs();
  servidor.close();
});
beforeEach(() => {
  pedidas = [];
  vi.stubEnv("WA_MOCK_ENABLED", "true");
  vi.stubEnv("APP_BASE_URL", `http://127.0.0.1:${puerto}`);
});

const inicial = (destino: string) =>
  `http://127.0.0.1:${puerto}/salto?a=${encodeURIComponent(destino)}`;

describe("descargarAdjuntoRemoto · redirecciones", () => {
  it("sigue un salto que se queda en el origen permitido", async () => {
    const r = await descargarAdjuntoRemoto(inicial("/destino"), "meta", 1024);
    expect(r.data.toString()).toBe("png");
    expect(pedidas).toHaveLength(2);
  });

  it.each([
    ["el mismo servidor por otro nombre", () => `http://localhost:${puerto}/destino`],
    ["la red interna", () => "http://169.254.169.254/latest/meta-data"],
    ["otro host público", () => "https://example.com/foto.png"],
  ])("se niega a saltar a %s y no llega a pedirlo", async (_nombre, destino) => {
    await expect(descargarAdjuntoRemoto(inicial(destino()), "meta", 1024)).rejects.toMatchObject({
      message: "La URL del adjunto no es de un origen permitido",
      gone: true,
    });
    expect(pedidas).toHaveLength(1);
  });
});
