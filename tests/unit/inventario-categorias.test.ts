import { describe, expect, it } from "vitest";
import { normalizarNombreCategoria, validarNombreCategoria } from "@/lib/inventario-categorias";

describe("normalizarNombreCategoria", () => {
  it("«Eléctrico», «electrico » y «ELÉCTRICO» dan la misma llave", () => {
    const llaves = ["Eléctrico", "electrico ", "ELÉCTRICO", "  Eĺectrico  "].map(normalizarNombreCategoria);
    expect(new Set(llaves).size).toBe(1);
    expect(llaves[0]).toBe("electrico");
  });
  it("colapsa espacios internos", () => {
    expect(normalizarNombreCategoria("Pintura   y\tacabados")).toBe("pintura y acabados");
  });
});

describe("validarNombreCategoria", () => {
  it("recorta y devuelve la llave", () => {
    expect(validarNombreCategoria("  Eléctrico ")).toEqual({ ok: true, name: "Eléctrico", nameKey: "electrico" });
  });
  it("rechaza vacío y largo", () => {
    expect(validarNombreCategoria("   ").ok).toBe(false);
    expect(validarNombreCategoria("a".repeat(60)).ok).toBe(true);
    expect(validarNombreCategoria("a".repeat(61)).ok).toBe(false);
  });
});
