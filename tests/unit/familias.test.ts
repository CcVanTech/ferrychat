import { describe, expect, it } from "vitest";
import { arbolDeFamilias, contarEnFamilia, familiaDe, puedeColgar, rutaDeFamilia, type Familia } from "@/lib/familias";

const f = (id: string, parentId: string | null = null, position = 0): Familia => ({ id, name: id.toUpperCase(), parentId, position });
const lista = [f("b", null, 1), f("a"), f("a1", "a", 1), f("a0", "a", 0)];

describe("familias", () => {
  it("arma el árbol en orden", () => {
    const arbol = arbolDeFamilias(lista);
    expect(arbol.map((x) => x.id)).toEqual(["a", "b"]);
    expect(arbol[0]!.hijas.map((x) => x.id)).toEqual(["a0", "a1"]);
  });
  it("cuenta los productos de la familia y sus subfamilias", () => {
    expect(contarEnFamilia(lista, [{ familyId: "a" }, { familyId: "a1" }, { familyId: "b" }, {}], "a")).toBe(2);
  });
  it("escribe la ruta y halla la familia madre", () => {
    expect(rutaDeFamilia(lista, "a1")).toBe("A › A1");
    expect(rutaDeFamilia(lista, null)).toBe("—");
    expect(familiaDe(lista, "a1")).toBe("a");
  });
  it("solo permite dos niveles", () => {
    expect(puedeColgar(lista, null, "a")).toBe(true);
    expect(puedeColgar(lista, null, "a1")).toBe(false);
    expect(puedeColgar(lista, "a", "b")).toBe(false);
    expect(puedeColgar(lista, "b", "b")).toBe(false);
    expect(puedeColgar(lista, "a1", "no-existe")).toBe(false);
  });
});
