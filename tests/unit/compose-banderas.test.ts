import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseNivelAgenteIa } from "@/server/agent/estado";

// Compose no usa `env_file`: una bandera que no esté en el `environment` del
// servicio `app` se queda en el .env y nunca llega al contenedor.
const compose = readFileSync(resolve(__dirname, "../../docker-compose.yml"), "utf8").replace(/\r\n?/g, "\n");
const app = compose.slice(compose.indexOf("\n  app:\n"), compose.indexOf("\n  nea:\n"));

describe("docker-compose.yml: banderas de módulo en el servicio app", () => {
  it.each(["CHANNELS", "AGENDA", "ATRIBUCION", "PEDIDOS", "API_V1", "AGENTE_IA"])(
    "%s llega al contenedor y queda vacía si no se define",
    (bandera) => {
      expect(app).toContain(`\n      ${bandera}: \${${bandera}:-}\n`);
    },
  );

  it("AGENTE_IA vacía significa lo mismo que ausente, no `off`", () => {
    expect(parseNivelAgenteIa("")).toBe(parseNivelAgenteIa(undefined));
    expect(parseNivelAgenteIa("")).toBe("ausente");
  });
});
