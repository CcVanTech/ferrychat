import { describe, expect, it } from "vitest";
import { contarRamas, indexarFamilias } from "@/lib/familias";
import { aplicarFiltros, contarFacetas, FILTROS_INICIALES, FILTRO_SIN_FAMILIA } from "@/lib/inventario-filtros";
import { cuerpoDeCambios, estadoInicial, hayCambios } from "@/lib/inventario-edicion";

const familia = (id: string, parentId: string | null, itemCount: number, name = id) => ({ id, name, parentId, itemCount });
const arbol = [
  familia("5", "4", 3), familia("4", "3", 0), familia("3", "2", 1), familia("2", "1", 0), familia("1", null, 2),
  familia("otra", null, 7, "Zeta"),
];

describe("familias del catálogo", () => {
  it("ordena estable, recorre cinco niveles, pliega ramas y suma descendientes una sola vez", () => {
    const indice = indexarFamilias(arbol);
    expect(indice.filas().map(({ familia: f, nivel }) => [f.id, nivel])).toEqual([
      ["1", 0], ["2", 1], ["3", 2], ["4", 3], ["5", 4], ["otra", 0],
    ]);
    expect(indice.filas(new Set(["2"])).map(({ familia: f }) => f.id)).toEqual(["1", "2", "otra"]);
    expect(indice.nombreRuta("5")).toBe("1 › 2 › 3 › 4 › 5");
    expect([...indice.rama("3")]).toEqual(["3", "4", "5"]);
    expect(contear(indice)).toEqual([
      ["1", { familyCount: 5, itemCount: 6 }], ["2", { familyCount: 4, itemCount: 4 }],
      ["3", { familyCount: 3, itemCount: 4 }], ["4", { familyCount: 2, itemCount: 3 }],
      ["5", { familyCount: 1, itemCount: 3 }], ["otra", { familyCount: 1, itemCount: 7 }],
    ]);
  });

  it("termina ante datos malformados y no publica rutas parciales", () => {
    const indice = indexarFamilias([familia("a", "b", 1), familia("b", "a", 1), familia("h", "ausente", 1), familia("s", null, 1)]);
    expect(indice.filas().map(({ familia: f }) => f.id)).toEqual(["s"]);
    expect(indice.ruta("a")).toEqual([]);
    expect(indice.ruta("h")).toEqual([]);
    expect([...indice.rama("a")]).toEqual(["a", "b"]);
    expect(indice.rama("ausente").size).toBe(0);
  });

  it("combina rama, rubro plano e inactivos con los conteos existentes", () => {
    const base = { sku: "A", name: "Producto", stock: 5, minimumStock: 1, active: false, priceMinor: 10,
      taxRateBps: null, updatedAt: "2026-12-01", categoryId: "categoria" };
    const items = [
      { ...base, familyId: "3" }, { ...base, familyId: "5" }, { ...base, familyId: "otra" },
      { ...base, familyId: null }, { ...base, familyId: "4", categoryId: "otra" },
    ];
    const filtros = { ...FILTROS_INICIALES, familia: "3", categorias: ["categoria"], estado: "inactivos" as const };
    const ahora = new Date();
    const rama = indexarFamilias(arbol).rama(filtros.familia);
    expect(aplicarFiltros(items, filtros, { ahora, rama })).toEqual(items.slice(0, 2));
    expect(contarFacetas(items, filtros, ahora, rama).estado).toEqual({ activos: 0, inactivos: 2, todos: 2 });
    expect(aplicarFiltros(items, { ...filtros, familia: FILTRO_SIN_FAMILIA }, { ahora })).toEqual([items[3]]);
  });

  it("solo manda familia si cambió y señala el borrador aunque sea el único cambio", () => {
    const inicial = estadoInicial({ name: "QA", sku: "QA", priceMinor: 100, taxRateBps: null, minimumStock: 0, familyId: "otra" });
    const actual = { ...inicial, familyId: "" };
    expect(hayCambios(inicial, actual, false)).toBe(true);
    expect(cuerpoDeCambios(inicial, actual, false)).toEqual({ ok: true, cuerpo: { familyId: null } });
    expect(cuerpoDeCambios(inicial, { ...inicial, name: "Otro" }, false)).toEqual({ ok: true, cuerpo: { name: "Otro" } });
  });
});

const contear = (indice: ReturnType<typeof indexarFamilias<(typeof arbol)[number]>>) => [...contarRamas(indice)].sort();
