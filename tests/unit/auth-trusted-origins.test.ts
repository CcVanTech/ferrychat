import { describe, expect, it } from "vitest";
import { parseTrustedOrigins, safeParseEnv } from "@/lib/env";

describe("parseTrustedOrigins", () => {
  it("vacío por defecto", () => {
    expect(parseTrustedOrigins(undefined)).toEqual({ origenes: [], invalidos: [] });
    expect(parseTrustedOrigins("")).toEqual({ origenes: [], invalidos: [] });
  });

  it("normaliza a origen, ignora vacíos y espacios, y deduplica", () => {
    const r = parseTrustedOrigins(
      " https://crm.midominio.com/ , ,http://localhost:3300/ruta?x=1,https://crm.midominio.com"
    );
    expect(r.origenes).toEqual(["https://crm.midominio.com", "http://localhost:3300"]);
    expect(r.invalidos).toEqual([]);
  });

  it("rechaza comodines, no-URL y protocolos no http(s)", () => {
    const r = parseTrustedOrigins("https://*.midominio.com,crm.midominio.com,ftp://x.com,*");
    expect(r.origenes).toEqual([]);
    expect(r.invalidos).toHaveLength(4);
  });
});

describe("AUTH_TRUSTED_ORIGINS en el esquema", () => {
  const base = {
    APP_BASE_URL: "http://localhost:3300",
    DATABASE_URL: "postgresql://a:b@localhost:5432/c",
    BETTER_AUTH_SECRET: "x".repeat(16),
    ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "verify-token",
  };

  it("sin la variable queda en lista vacía", () => {
    const r = safeParseEnv(base);
    expect(r.success && r.data.AUTH_TRUSTED_ORIGINS).toEqual([]);
  });

  it("acepta una lista válida y falla con mensaje claro si hay comodín", () => {
    const ok = safeParseEnv({ ...base, AUTH_TRUSTED_ORIGINS: "https://a.com/" });
    expect(ok.success && ok.data.AUTH_TRUSTED_ORIGINS).toEqual(["https://a.com"]);
    const mal = safeParseEnv({ ...base, AUTH_TRUSTED_ORIGINS: "https://*.a.com" });
    expect(mal.success).toBe(false);
    if (!mal.success) expect(mal.error.issues[0]?.message).toContain("sin comodines");
  });
});
