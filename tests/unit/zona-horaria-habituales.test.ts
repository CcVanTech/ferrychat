import { describe, expect, it } from "vitest";
import { HABITUALES } from "@/components/settings/zona-horaria-client";

describe("zonas habituales de ajustes", () => {
  it("no repite ninguna zona (React exige claves únicas)", () => {
    const zonas = HABITUALES.map(([z]) => z);
    expect(new Set(zonas).size).toBe(zonas.length);
  });

  it("cada zona la acepta Intl", () => {
    // supportedValuesOf lista solo nombres canónicos (p. ej. America/Buenos_Aires),
    // así que se valida con DateTimeFormat, que acepta también los alias.
    for (const [z] of HABITUALES) {
      expect(() => new Intl.DateTimeFormat("es", { timeZone: z }), `zona no válida: ${z}`).not.toThrow();
    }
  });
});
