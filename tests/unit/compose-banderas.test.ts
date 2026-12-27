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

describe("composes sin comentarios", () => {
  it.each(["docker-compose.yml", "docker-compose.dev.yml"])("%s no tiene líneas de comentario", (archivo) => {
    const texto = readFileSync(resolve(__dirname, "../..", archivo), "utf8");
    expect(texto).not.toMatch(/^\s*#/m);
  });
});

describe("directorio de archivos de FerryChat", () => {
  it("permite cambiar solo /data de app y conserva el volumen existente por defecto", () => {
    const montaje = "${FERRYCHAT_DATA_DIR:-ferrychat_data}:/data";
    expect(app).toContain(`\n      - ${montaje}\n`);
    expect(compose.match(/\bFERRYCHAT_DATA_DIR\b/g)).toEqual(["FERRYCHAT_DATA_DIR"]);
    expect(compose).toMatch(/\nvolumes:\n(?:[^\n]+\n)*  ferrychat_data:\n/);
    expect(compose).toContain("\n      - ferrychat_pg:/var/lib/postgresql/data\n");
  });

  it("documenta una ruta absoluta comentada en la sección de despliegue", () => {
    const env = readFileSync(resolve(__dirname, "../../.env.example"), "utf8").replace(/\r\n?/g, "\n");
    const despliegue = env.split("# DESPLIEGUE (compose)\n")[1]?.split("\n\n")[0];
    expect(despliegue).toMatch(/^# FERRYCHAT_DATA_DIR=\//m);
    expect(env).not.toMatch(/^FERRYCHAT_DATA_DIR=/m);
  });
});

describe("módulos opcionales: solo por variables de entorno", () => {
  const BANDERAS = /\b(CHANNELS|AGENDA|ATRIBUCION|PEDIDOS|API_V1|AGENTE_IA)\b\s*[=:]\s*(?!\$\{\1:-\})["']?[\w]/;
  const leer = (f: string) => readFileSync(resolve(__dirname, "../..", f), "utf8").replace(/\r\n?/g, "\n");

  it.each(["docker-compose.yml", "docker-compose.dev.yml", "Dockerfile", ".github/workflows/docker-build-publish.yml"])(
    "%s no enciende ninguno",
    (archivo) => expect(leer(archivo)).not.toMatch(BANDERAS),
  );

  it(".env.example los trae todos comentados", () => {
    for (const bandera of ["CHANNELS", "AGENDA", "ATRIBUCION", "PEDIDOS", "API_V1", "AGENTE_IA"]) {
      expect(leer(".env.example")).toMatch(new RegExp(`^# ${bandera}=`, "m"));
      expect(leer(".env.example")).not.toMatch(new RegExp(`^${bandera}=.`, "m"));
    }
  });
});
