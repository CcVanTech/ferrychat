import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// El operador habilita el módulo de agente desde la terminal del contenedor:
// la imagen tiene que llevar el CLI empaquetado, como migrate y seed-demo.
const leer = (ruta: string) => readFileSync(resolve(__dirname, "../..", ruta), "utf8");

describe("imagen: CLI que habilita el agente de IA", () => {
  it("se empaqueta con el alias @ y llega ejecutable como agente-ia.mjs", () => {
    const dockerfile = leer("Dockerfile");
    expect(dockerfile).toMatch(/esbuild scripts\/agente-ia\.ts --bundle[\s\S]{0,120}--outfile=agente-ia\.bundle\.mjs --alias:@=\.\/src/);
    expect(dockerfile).toContain(
      "COPY --from=builder --chown=ferrychat:ferrychat /app/agente-ia.bundle.mjs ./agente-ia.mjs",
    );
  });

  it("la ayuda muestra las dos formas de ejecutarlo", () => {
    const cli = leer("scripts/agente-ia.ts");
    expect(cli).toContain("node agente-ia.mjs <estado|habilitar|revocar>");
    expect(cli).toContain("pnpm run-ts scripts/agente-ia.ts <estado|habilitar|revocar>");
  });
});
