import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { preflightAislado } from "../../scripts/lib/e2e-preflight.mjs";

/** 137 — El arnés no escribe hasta saber que la app usa mocks y SU base aislada. */
const BASE = "http://127.0.0.1:4100";
const ENV = {
  DATABASE_URL: "postgres://usuario:secreto-db@127.0.0.1:5432/ferry_e2e_w_abc_1",
  META_GRAPH_BASE_URL: `${BASE}/api/dev/wa-mock/graph`, OPENROUTER_BASE_URL: `${BASE}/api/dev/ai-mock`,
  WA_MOCK_ENABLED: "true", API_V1: "on", PEDIDOS: "on", AGENDA: "on",
};

const BIEN = { meta: true, instagram: true, ia: true };
function montar(opciones: { mock?: number; destinos?: unknown; mismaBase?: boolean; orgs?: number; explota?: boolean } = {}) {
  const sondas: RequestInit[] = [];
  const escrituras: string[] = [];
  let metadata: string | null = null;
  const sql = (partes: TemplateStringsArray, ...valores: unknown[]) => {
    if (opciones.explota) return Promise.reject(new Error(`no conecta: ${ENV.DATABASE_URL}`));
    if (partes[0]!.startsWith("update")) {
      metadata = valores[0] as string | null;
      escrituras.push(String(metadata));
      return Promise.resolve([]);
    }
    return Promise.resolve(Array.from({ length: opciones.orgs ?? 1 }, () => ({ id: "org", metadata: null, propia: true })));
  };
  const pedir = async (url: string, init?: RequestInit) => {
    sondas.push(init!);
    return url.endsWith("/login")
      ? new Response(opciones.mismaBase === false ? "FerryChat" : (metadata ?? ""))
      : new Response(JSON.stringify(opciones.destinos ?? BIEN), { status: opciones.mock ?? 200 });
  };
  const correr = (env: Record<string, string> = ENV, base = BASE) =>
    preflightAislado({ env, base, email: "e2e@qa.test", sql, pedir });
  return { correr, escrituras, sondas };
}

describe("preflight del arnés", () => {
  it("con todo en orden pasa y deja la marca deshecha", async () => {
    const { correr, escrituras, sondas } = montar();
    await correr();
    expect(sondas.map((s) => [s.redirect, s.signal instanceof AbortSignal])).toEqual([["manual", true], ["manual", true]]);
    expect(escrituras).toHaveLength(2);
    expect(escrituras[1]).toBe("null");
  });

  it.each([
    ["base que no creó el runner", { DATABASE_URL: "postgres://u:p@localhost:5432/ferrychat" }],
    ["base remota", { DATABASE_URL: "postgres://u:p@db.ejemplo.com/ferry_e2e_w_x_1" }],
    ["Meta real", { META_GRAPH_BASE_URL: "https://graph.facebook.com" }],
    ["proveedor real", { OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1" }],
    ["sin mocks", { WA_MOCK_ENABLED: "false" }],
  ])("%s: aborta sin escribir", async (_nombre, cambio) => {
    const { correr, escrituras } = montar();
    await expect(correr({ ...ENV, ...cambio })).rejects.toThrow();
    expect(escrituras).toEqual([]);
  });

  it("app sin mocks u otra cantidad de negocios: aborta sin escribir", async () => {
    for (const opciones of [{ mock: 404 }, { orgs: 2 }, { orgs: 0 }]) {
      const { correr, escrituras } = montar(opciones);
      await expect(correr()).rejects.toThrow();
      expect(escrituras).toEqual([]);
    }
  });

  it.each([
    ["Meta", { ...BIEN, meta: false }],
    ["Instagram", { ...BIEN, instagram: false }],
    ["IA", { ...BIEN, ia: false }],
    ["Meta", {}],
  ])("mocks encendidos pero la app manda %s a otro sitio (%o): aborta sin escribir", async (nombre, destinos) => {
    const { correr, escrituras } = montar({ destinos });
    await expect(correr()).rejects.toThrow(`destino de ${nombre}`);
    expect(escrituras).toEqual([]);
  });

  it("con servidores locales de verdad: no sigue redirecciones ni espera sin tope", async () => {
    let seguidas = 0;
    const otro = createServer((_q, r) => {
      seguidas++;
      r.end(JSON.stringify(BIEN));
    });
    let modo = "redirige";
    const app = createServer((_q, r) => {
      if (modo === "redirige") r.writeHead(302, { location: `http://127.0.0.1:${(otro.address() as AddressInfo).port}/` }).end();
    });
    await Promise.all([otro, app].map((s) => new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok))));
    const base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
    const env = { ...ENV, META_GRAPH_BASE_URL: `${base}/api/dev/wa-mock/graph`, OPENROUTER_BASE_URL: `${base}/api/dev/ai-mock` };
    const sinBd = () => Promise.reject(new Error("no se debía llegar a la base"));
    try {
      await expect(preflightAislado({ env, base, email: "e2e@qa.test", sql: sinBd })).rejects.toThrow("no acredita");
      expect(seguidas).toBe(0);
      modo = "cuelga";
      await expect(preflightAislado({ env, base, email: "e2e@qa.test", sql: sinBd, topeMs: 200 })).rejects.toThrow("no se pudo verificar");
    } finally {
      app.closeAllConnections();
      app.close();
      otro.close();
    }
  });

  it("la app usa otra base: aborta y restaura la marca", async () => {
    const { correr, escrituras } = montar({ mismaBase: false });
    await expect(correr()).rejects.toThrow("misma base");
    expect(escrituras.at(-1)).toBe("null");
  });

  it("un error no enseña la URL ni la clave de la base", async () => {
    const error = await montar({ explota: true }).correr().catch((e: Error) => e);
    expect((error as Error).message).toBe("no se pudo verificar la app o la base");
    expect(String((error as Error).stack)).not.toContain("secreto-db");
  });
});
