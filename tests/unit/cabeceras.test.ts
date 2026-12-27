import { afterEach, describe, expect, it } from "vitest";
import { CABECERAS_DE_SEGURIDAD, usaHttps } from "@/lib/cabeceras";
import { middleware } from "@/middleware";

const ORIGINAL = process.env.APP_BASE_URL;
afterEach(() => {
  process.env.APP_BASE_URL = ORIGINAL;
});

const hsts = (url: string) => {
  process.env.APP_BASE_URL = url;
  return middleware().headers.get("strict-transport-security");
};

describe("cabeceras de seguridad", () => {
  it("HSTS solo con APP_BASE_URL https y sin preload", () => {
    expect(hsts("https://crm.ejemplo.test")).toBe("max-age=15552000");
    expect(hsts("http://localhost:3000")).toBeNull();
    expect(usaHttps(undefined)).toBe(false);
  });

  it("no apaga el micrófono ni la cámara de la propia app", () => {
    const base = Object.fromEntries(CABECERAS_DE_SEGURIDAD[0]!.headers.map((h) => [h.key, h.value]));
    expect(base["Permissions-Policy"]).toContain("microphone=(self)");
    expect(base["Permissions-Policy"]).toContain("camera=(self)");
    expect(base["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("la CSP no pisa la de los adjuntos ni restringe el formulario del consentimiento OAuth", () => {
    const [, general, oauth] = CABECERAS_DE_SEGURIDAD;
    const cubre = (ruta: string) => new RegExp(`^${general!.source}$`).test(ruta);
    expect(cubre("/inbox")).toBe(true);
    expect(cubre("/api/media/ma_1")).toBe(false);
    expect(cubre("/oauth/authorize")).toBe(false);
    expect(oauth!.headers[0]!.value).not.toContain("form-action");
  });
});
