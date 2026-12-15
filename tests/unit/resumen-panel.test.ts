import { describe, expect, it } from "vitest";
import { resumenFicha, resumenNotas } from "@/lib/resumen-panel";

describe("resumenFicha", () => {
  it("singular, plural y vacío", () => {
    expect(resumenFicha(0)).toBe("Sin datos");
    expect(resumenFicha(1)).toBe("1 dato");
    expect(resumenFicha(4)).toBe("4 datos");
  });
});

describe("resumenNotas", () => {
  it("vacío o solo espacios", () => {
    expect(resumenNotas("")).toBe("Sin notas");
    expect(resumenNotas("  \n \n")).toBe("Sin notas");
  });
  it("toma la primera línea con contenido", () => {
    expect(resumenNotas("\n  Prefiere factura\nOtra")).toBe("Prefiere factura");
  });
  it("recorta lo largo con elipsis", () => {
    const r = resumenNotas("a".repeat(60), 10);
    expect(r).toHaveLength(10);
    expect(r.endsWith("…")).toBe(true);
  });
});
