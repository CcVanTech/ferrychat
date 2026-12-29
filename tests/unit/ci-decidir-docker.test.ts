import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Decisión de construir Docker (scripts/decidir-docker.sh): la marca solo
// salta cuando hay hit exacto, corrida saltable y huella no vacía. Cualquier
// otra combinación construye.
const SCRIPT = resolve(__dirname, "../../scripts/decidir-docker.sh");

function decidir(env: Record<string, string>): string {
  const entorno: NodeJS.ProcessEnv = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", NODE_ENV: "test", ...env };
  const r = spawnSync("bash", [SCRIPT], { encoding: "utf8", env: entorno });
  expect(r.status).toBe(0);
  const linea = (r.stdout ?? "").trim().split("\n").find((l) => l.startsWith("construir="));
  return linea ?? "";
}

const HUELLA = "ab".repeat(20);

describe("decidir-docker: salto y fallback", () => {
  it("sin Docker requerido no construye", () => {
    expect(decidir({ DOCKER: "false", SALTABLE: "true", HIT: "true", FINGERPRINT: HUELLA })).toBe("construir=false");
  });

  it("hit exacto en corrida saltable: no construye", () => {
    expect(decidir({ DOCKER: "true", SALTABLE: "true", HIT: "true", FINGERPRINT: HUELLA })).toBe("construir=false");
  });

  it("miss de la marca: construye", () => {
    expect(decidir({ DOCKER: "true", SALTABLE: "true", HIT: "false", FINGERPRINT: HUELLA })).toBe("construir=true");
  });

  it("sin consulta de marca (huella vacía o no se miró): construye", () => {
    expect(decidir({ DOCKER: "true", SALTABLE: "true", HIT: "", FINGERPRINT: HUELLA })).toBe("construir=true");
    expect(decidir({ DOCKER: "true", SALTABLE: "true", HIT: "true", FINGERPRINT: "" })).toBe("construir=true");
  });

  it("hit en corrida no saltable (manual, push a main, dudas): construye igual", () => {
    expect(decidir({ DOCKER: "true", SALTABLE: "false", HIT: "true", FINGERPRINT: HUELLA })).toBe("construir=true");
  });

  it("sin Docker declarado (variables vacías) no construye: el clasificador siempre lo declara", () => {
    expect(decidir({})).toBe("construir=false");
  });
});
