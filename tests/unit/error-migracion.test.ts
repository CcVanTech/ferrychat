import path from "node:path";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describirFalloDeMigracion } from "../../scripts/lib/error-migracion.mjs";

const carpeta = path.resolve(import.meta.dirname, "..", "..", "drizzle");

describe("fallo de migración sin valores", () => {
  it("da código, tabla, restricción y la sentencia del archivo; nunca los datos", () => {
    const primerArchivo = readdirSync(carpeta).filter((f) => f.endsWith(".sql")).sort()[0]!;
    const primera = readFileSync(path.join(carpeta, primerArchivo), "utf8").split("--> statement-breakpoint")[0]!;
    const causa = Object.assign(new Error("Key (phone)=(593991234567) already exists"), {
      name: "PostgresError", code: "23505", table_name: "contact", constraint_name: "contact_uq",
      detail: "593991234567", query: primera, parameters: ["bea@ejemplo.com"],
    });
    const salida = describirFalloDeMigracion(
      Object.assign(new Error("Failed query params: 593991234567"), { query: primera, cause: causa }),
      carpeta
    );
    expect(salida).toContain("codigo=23505 tabla=contact restriccion=contact_uq");
    expect(salida).toMatch(/migración: 0000_\S+\.sql \(sentencia 1\)\nCREATE/);
    expect(salida).not.toMatch(/593991234567|bea@|params/);
  });

  it("DATABASE_URL inválida: pista, sin la URL ni su clave", () => {
    const err = Object.assign(new TypeError("Invalid URL"), { code: "ERR_INVALID_URL", input: "postgres://u:clave-secreta@[x" });
    const salida = describirFalloDeMigracion(err, carpeta);
    expect(salida).toContain("DATABASE_URL no es una URL válida");
    expect(salida).not.toContain("clave-secreta");
  });
});
