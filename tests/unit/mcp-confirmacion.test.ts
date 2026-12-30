import { describe, expect, it } from "vitest";
import { argumentosInvalidos, exigeConfirmacion, huellaDe } from "@/server/mcp/confirmacion";
import type { Llamada } from "@/server/mcp/herramientas";

/**
 * 137 — Lo de la confirmación que no necesita base. El almacén, el consumo y
 * los topes van contra Postgres en `mcp-confirmacion-almacen-postgres.test.ts`.
 */
const llamada = (body: unknown, extra: Partial<Llamada> = {}): Llamada => ({
  handler: async () => new Response(), method: "PUT", path: "/api/v1/ai", body, ...extra,
});

describe("confirmación del MCP", () => {
  it("los argumentos se validan con los esquemas reales", () => {
    expect(argumentosInvalidos("save_ai_key", llamada({ provider: "openrouter", model: "m" }))).toBeNull();
    for (const [herramienta, l] of [
      ["save_ai_key", llamada({ provider: "otro", model: "m" })],
      ["load_role", llamada({ role: "inventado" })],
      ["update_agent_config", llamada({ instructions: "x".repeat(8001) })],
      ["update_agent_config", llamada({ enabled: "sí" })],
      ["delete_knowledge", llamada(undefined, { params: { id: "../x" } })],
      ["delete_pipeline_stage", llamada(undefined, { params: { id: "st_1" }, query: { moveTo: "st_1" } })],
    ] as const) {
      expect(argumentosInvalidos(herramienta, l), herramienta).not.toBeNull();
    }
  });

  it("qué exige aprobación", () => {
    for (const h of ["delete_knowledge", "delete_pipeline_stage", "delete_quick_reply", "load_role", "save_ai_key"]) {
      expect(exigeConfirmacion(h, llamada({})), h).toBe(true);
    }
    expect(exigeConfirmacion("update_agent_config", llamada({ name: "Ana" }))).toBe(false);
    expect(exigeConfirmacion("update_agent_config", llamada({ enabled: false }))).toBe(true);
  });

  it("la huella depende de la clave de la instancia y no del orden de las llaves", () => {
    process.env.ENCRYPTION_KEY ||= Buffer.alloc(32, 9).toString("base64");
    Object.assign(process.env, {
      APP_BASE_URL: process.env.APP_BASE_URL || "http://localhost:3000",
      DATABASE_URL: process.env.DATABASE_URL || "postgresql://t:t@localhost:5432/t",
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET || "secret-de-test-suficiente",
      META_WEBHOOK_VERIFY_TOKEN: process.env.META_WEBHOOK_VERIFY_TOKEN || "verify-test",
    });
    const a = huellaDe("save_ai_key", llamada({ model: "m", token: "sk-or-secreto-1234" }));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDe("save_ai_key", llamada({ token: "sk-or-secreto-1234", model: "m" }))).toBe(a);
    expect(huellaDe("save_ai_key", llamada({ model: "m", token: "sk-or-OTRO-1234" }))).not.toBe(a);
  });
});
