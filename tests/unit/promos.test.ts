import { describe, expect, it } from "vitest";
import { descuentoPorLinea, expandirFamilias, normalizarCodigo, rechazoDeCodigo, textoAplicaA } from "@/lib/promos";

const todo = { kind: "percent" as const, valueMinor: 1000, appliesToAll: true, itemIds: [] };
const lineas = [{ itemId: "a", subtotalMinor: 2960 }, { itemId: "b", subtotalMinor: 4440 }];

describe("descuento por línea", () => {
  it("aplica el porcentaje a todo el pedido", () => {
    expect(descuentoPorLinea(lineas, todo)).toEqual([296, 444]);
  });
  it("solo toca los productos que cubre el código", () => {
    expect(descuentoPorLinea(lineas, { ...todo, appliesToAll: false, itemIds: ["b"] })).toEqual([0, 444]);
  });
  it("un monto fijo se reparte sin pasarse ni perder centavos", () => {
    const d = descuentoPorLinea(lineas, { kind: "fixed", valueMinor: 500, appliesToAll: true, itemIds: [] });
    expect(d.reduce((s, x) => s + x, 0)).toBe(500);
    expect(d.every((x, i) => x <= lineas[i]!.subtotalMinor)).toBe(true);
  });
  it("un monto fijo mayor al pedido solo lo deja en cero", () => {
    const d = descuentoPorLinea(lineas, { kind: "fixed", valueMinor: 999_999, appliesToAll: true, itemIds: [] });
    expect(d).toEqual([2960, 4440]);
  });
  it("sin líneas cubiertas no hay descuento", () => {
    expect(descuentoPorLinea(lineas, { ...todo, appliesToAll: false, itemIds: ["z"] })).toEqual([0, 0]);
    expect(descuentoPorLinea([], todo)).toEqual([]);
  });
});

describe("validar un código", () => {
  const base = { ...todo, active: true, validFrom: null, validTo: null, maxUses: null };
  const ctx = { hoy: "2026-12-17", usos: 0, itemIdsDelPedido: ["a"] };
  it("acepta un código vigente", () => expect(rechazoDeCodigo(base, ctx)).toBeNull());
  it("rechaza pausado, fuera de fecha y agotado", () => {
    expect(rechazoDeCodigo({ ...base, active: false }, ctx)).toBe("inactivo");
    expect(rechazoDeCodigo({ ...base, validTo: "2026-12-16" }, ctx)).toBe("vencido");
    expect(rechazoDeCodigo({ ...base, validFrom: "2026-12-18" }, ctx)).toBe("aun_no");
    expect(rechazoDeCodigo({ ...base, maxUses: 3 }, { ...ctx, usos: 3 })).toBe("agotado");
  });
  it("rechaza si no cubre ningún producto del pedido", () => {
    expect(rechazoDeCodigo({ ...base, appliesToAll: false, itemIds: ["z"] }, ctx)).toBe("sin_productos");
  });
  it("normaliza el código", () => expect(normalizarCodigo(" obra 10 ")).toBe("OBRA10"));
});

describe("códigos por familia", () => {
  const familias = [
    { id: "f1", name: "Pinturas", parentId: null },
    { id: "s1", name: "Interior", parentId: "f1" },
    { id: "f2", name: "Tubería", parentId: null },
  ];
  const base = { kind: "percent" as const, valueMinor: 1000, appliesToAll: false, itemIds: [] as string[] };
  it("marcar una familia incluye sus subfamilias, también las nuevas", () => {
    expect(expandirFamilias(familias, ["f1"]).sort()).toEqual(["f1", "s1"]);
    expect(expandirFamilias([...familias, { id: "s2", name: "Exterior", parentId: "f1" }], ["f1"])).toContain("s2");
    expect(expandirFamilias(familias, ["s1"])).toEqual(["s1"]);
  });
  it("descuenta solo las líneas de la familia", () => {
    const promo = { ...base, familyIds: ["f1", "s1"] };
    const d = descuentoPorLinea([
      { itemId: "a", familyId: "s1", subtotalMinor: 10_000 },
      { itemId: "b", familyId: "f2", subtotalMinor: 10_000 },
      { itemId: "c", familyId: null, subtotalMinor: 10_000 },
    ], promo);
    expect(d).toEqual([1000, 0, 0]);
  });
  it("un producto en varias reglas del mismo código se descuenta una sola vez", () => {
    const promo = { ...base, itemIds: ["a"], familyIds: ["s1"] };
    expect(descuentoPorLinea([{ itemId: "a", familyId: "s1", subtotalMinor: 10_000 }], promo)).toEqual([1000]);
  });
  it("rechaza si ninguna línea cae en la familia", () => {
    const promo = { ...base, familyIds: ["f1"], active: true, validFrom: null, validTo: null, maxUses: null };
    const ctx = { hoy: "2026-12-17", usos: 0, itemIdsDelPedido: ["b"], lineasDelPedido: [{ itemId: "b", familyId: "f2" }] };
    expect(rechazoDeCodigo(promo, ctx)).toBe("sin_productos");
    expect(rechazoDeCodigo(promo, { ...ctx, lineasDelPedido: [{ itemId: "b", familyId: "f1" }] })).toBeNull();
  });
  it("describe a qué aplica", () => {
    expect(textoAplicaA({ ...base, familyIds: ["f1"] }, familias)).toBe("Familia: Pinturas");
    expect(textoAplicaA({ ...base, familyIds: ["s1"], itemIds: ["x"] }, familias)).toBe("Subfamilia: Pinturas › Interior · 1 producto");
    expect(textoAplicaA({ ...base, appliesToAll: true, familyIds: [] }, familias)).toBe("Todo el catálogo");
  });
});
