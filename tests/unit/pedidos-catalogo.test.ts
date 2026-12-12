import { describe, expect, it } from "vitest";
import {
  ajustarAlStock, avisosDeCambio, categoriasDe, columnasRejilla, conCantidad, controlDeArticulo,
  filtrarCatalogo, mostradoDesdeCatalogo, textoResumen, topeDeStock, totalesDeBandeja,
  type ArticuloCatalogo,
} from "@/lib/pedidos-catalogo";

const a = (id: string, o: Partial<ArticuloCatalogo> = {}): ArticuloCatalogo => ({
  id, sku: `SKU-${id}`, name: `Artículo ${id}`, stock: 5, unit: "pza", active: true, priceMinor: 1000, ...o,
});
const dinero = (c: number) => `$${(c / 100).toFixed(2)}`;

describe("catálogo: filtros", () => {
  const items = [
    a("1", { name: "Lámina galvanizada", category: { id: "c1", name: "Techos", icon: null } }),
    a("2", { name: "Clavo", sku: "CL-1", category: { id: "c2", name: "Fijación", icon: null } }),
    a("3", { name: "Tornillo" }),
  ];
  it("busca sin tildes ni mayúsculas, por nombre o SKU", () => {
    expect(filtrarCatalogo(items, "LAMINA", null).map((i) => i.id)).toEqual(["1"]);
    expect(filtrarCatalogo(items, "cl-1", null).map((i) => i.id)).toEqual(["2"]);
    expect(filtrarCatalogo(items, "  ", null)).toHaveLength(3);
  });
  it("filtra por categoría y la combina con la búsqueda", () => {
    expect(filtrarCatalogo(items, "", "c2").map((i) => i.id)).toEqual(["2"]);
    expect(filtrarCatalogo(items, "lamina", "c2")).toEqual([]);
  });
  it("lista las categorías con artículos, ordenadas", () => {
    expect(categoriasDe(items).map((c) => c.nombre)).toEqual(["Fijación", "Techos"]);
  });
});

describe("catálogo: control de la tarjeta", () => {
  it("agregar / stepper / sin stock", () => {
    expect(controlDeArticulo(5, 0)).toBe("agregar");
    expect(controlDeArticulo(5, 2)).toBe("stepper");
    expect(controlDeArticulo(0, 0)).toBe("sin_stock");
    expect(controlDeArticulo(0, 1)).toBe("stepper");
    expect(topeDeStock(-3)).toBe(0);
  });
  it("2 columnas a 360 px y 3 solo si caben sin desbordar", () => {
    expect(columnasRejilla(336)).toBe(2);
    expect(columnasRejilla(366)).toBe(2);
    expect(columnasRejilla(500)).toBe(3);
    expect(columnasRejilla(0)).toBe(2);
    expect(columnasRejilla(2000)).toBe(3);
  });
});

describe("catálogo: bandeja", () => {
  const cat = [a("1", { priceMinor: 1000 }), a("2", { priceMinor: 250 }), a("3", { priceMinor: null })];
  it("totaliza artículos, unidades y dinero", () => {
    const t = totalesDeBandeja([{ inventoryItemId: "1", quantity: 2 }, { inventoryItemId: "2", quantity: 4 }], cat);
    expect(t).toEqual({ articulos: 2, unidades: 6, totalMinor: 3000, sinPrecio: false });
    expect(textoResumen(t, "$30.00")).toBe("2 artículos · $30.00");
    expect(textoResumen({ articulos: 1 }, "$1.00")).toBe("1 artículo · $1.00");
  });
  it("marca los renglones sin precio", () => {
    expect(totalesDeBandeja([{ inventoryItemId: "3", quantity: 1 }], cat).sinPrecio).toBe(true);
  });
  it("conCantidad agrega, cambia y quita con 0", () => {
    const base = [{ inventoryItemId: "1", quantity: 1 }];
    expect(conCantidad(base, "2", 3)).toEqual([...base, { inventoryItemId: "2", quantity: 3 }]);
    expect(conCantidad(base, "1", 4)).toEqual([{ inventoryItemId: "1", quantity: 4 }]);
    expect(conCantidad(base, "1", 0)).toEqual([]);
    expect(base).toHaveLength(1);
  });
  it("ajusta cantidades al stock actual", () => {
    const r = ajustarAlStock([{ inventoryItemId: "1", quantity: 9 }, { inventoryItemId: "2", quantity: 2 }], [a("1", { stock: 3 }), a("2", { stock: 0 })]);
    expect(r).toEqual([{ inventoryItemId: "1", quantity: 3 }, { inventoryItemId: "2", quantity: 2 }]);
  });
});

describe("catálogo: aviso de cambio al recargar", () => {
  const renglones = [{ inventoryItemId: "1", quantity: 2 }];
  const vistoAntes = mostradoDesdeCatalogo(renglones, [a("1", { priceMinor: 1000, stock: 5, name: "Cable" })]);

  it("sin cambios no avisa", () => {
    expect(avisosDeCambio(vistoAntes, [a("1", { priceMinor: 1000, stock: 5, name: "Cable" })], dinero)).toEqual([]);
  });
  it("avisa del precio con el formato de la maqueta", () => {
    const r = avisosDeCambio(vistoAntes, [a("1", { priceMinor: 1250, stock: 5, name: "Cable" })], dinero);
    expect(r.map((x) => x.texto)).toEqual(["El precio de Cable cambió de $10.00 a $12.50"]);
    expect(r[0]?.tipo).toBe("precio");
  });
  it("avisa del stock", () => {
    const r = avisosDeCambio(vistoAntes, [a("1", { priceMinor: 1000, stock: 1, name: "Cable" })], dinero);
    expect(r.map((x) => x.texto)).toEqual(["Quedan 1 de Cable"]);
  });
  it("precio y stock a la vez dan dos avisos; un artículo inactivo cuenta como 0", () => {
    expect(avisosDeCambio(vistoAntes, [a("1", { priceMinor: 900, stock: 2, name: "Cable" })], dinero)).toHaveLength(2);
    expect(avisosDeCambio(vistoAntes, [a("1", { active: false, name: "Cable" })], dinero).map((x) => x.texto)).toContain("Quedan 0 de Cable");
  });
  it("ignora lo que no se mostraba (sin precio o sin stock previos)", () => {
    const m = new Map([["1", { name: "Cable" }]]);
    expect(avisosDeCambio(m, [a("1", { priceMinor: 1, stock: 0 })], dinero)).toEqual([]);
  });
});

import { describe as describeModo, expect as expectModo, it as itModo } from "vitest";
import { modoCatalogo } from "@/lib/pedidos-catalogo";

describeModo("modoCatalogo", () => {
  itModo("pantalla completa por debajo de 700 px y diálogo desde 700", () => {
    expectModo(modoCatalogo(360)).toBe("pantalla");
    expectModo(modoCatalogo(390)).toBe("pantalla");
    expectModo(modoCatalogo(699)).toBe("pantalla");
    expectModo(modoCatalogo(700)).toBe("dialogo");
    expectModo(modoCatalogo(1280)).toBe("dialogo");
  });
  itModo("un ancho inválido cuenta como móvil", () => {
    expectModo(modoCatalogo(0)).toBe("pantalla");
    expectModo(modoCatalogo(Number.NaN)).toBe("pantalla");
  });
});
