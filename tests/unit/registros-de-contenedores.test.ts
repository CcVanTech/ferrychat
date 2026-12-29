import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Lo que anotan Caddy y Postgres del compose (docs/agents/registro.md).
const leer = (f: string) => readFileSync(resolve(__dirname, "../..", f), "utf8").replace(/\r\n?/g, "\n");

describe("registros de Caddy y Postgres sin datos", () => {
  it("el filtro de Caddy oculta el token de los webhooks y la query", () => {
    const m = /request>uri regexp "(.+)" "(.+)"\n/.exec(leer("Caddyfile"));
    expect(m).not.toBeNull();
    // Caddy (Go) y JS entienden igual esta expresión; `\\?` es `\?` dentro de comillas.
    const filtrar = (uri: string) =>
      uri.replace(new RegExp(m![1]!.replace(/\\\\/g, "\\"), "g"), m![2]!.replace("${1}", "$1"));
    for (const canal of ["wa", "ig", "messenger", "tiktok"]) {
      const salida = filtrar(`/api/webhooks/${canal}/SECRETO?hub.verify_token=SECRETO`);
      expect(salida).toContain(`/api/webhooks/${canal}/[oculto]`);
      expect(salida).not.toContain("SECRETO");
    }
    expect(filtrar("/api/contacts?q=SECRETO")).toBe("/api/contacts[oculto]");
    expect(filtrar("/api/health")).toBe("/api/health");
  });

  it("Postgres no anota los ERROR de consultas ni sentencias", () => {
    expect(leer("docker-compose.yml")).toContain(
      'command: ["postgres", "-c", "log_min_messages=log", "-c", "log_min_error_statement=panic"]'
    );
  });
});
