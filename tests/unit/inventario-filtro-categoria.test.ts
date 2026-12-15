import { describe, expect, it } from "vitest";
import {
  FILTROS_INICIALES, aplicarFiltros, cantidadFiltrosActivos, chipsActivos, contarFacetas, depurarCategorias,
  hayFiltros, leerCategoriasDeUrl, quitarChip, valorUrlDeCategorias, type ArticuloFiltrable,
} from "@/lib/inventario-filtros";

const AHORA = new Date("2026-06-01T12:00:00Z");
const art = (sku: string, categoryId: string | null, over: Partial<ArticuloFiltrable> = {}): ArticuloFiltrable => ({
  name: `Artículo ${sku}`, sku, stock: 10, minimumStock: 2, active: true, priceMinor: 100,
  taxRateBps: null, updatedAt: "2026-05-30T10:00:00Z", categoryId, ...over,
});
const ITEMS = [art("A1", "c1"), art("A2", "c1"), art("B1", "c2"), art("S1", null), art("S2", null, { stock: 0 })];
const con = (parcial: object) => ({ ...FILTROS_INICIALES, ...parcial });

describe("filtro por categoría", () => {
  it("sin selección no filtra", () => {
    expect(aplicarFiltros(ITEMS, FILTROS_INICIALES, { ahora: AHORA })).toHaveLength(5);
  });

  it("selección múltiple y «Sin categoría» se unen con «o»", () => {
    const skus = (f: object) => aplicarFiltros(ITEMS, con(f), { ahora: AHORA }).map((i) => i.sku);
    expect(skus({ categorias: ["c1"] })).toEqual(["A1", "A2"]);
    expect(skus({ categorias: ["c1", "c2"] })).toEqual(["A1", "A2", "B1"]);
    expect(skus({ sinCategoria: true })).toEqual(["S1", "S2"]);
    expect(skus({ categorias: ["c2"], sinCategoria: true })).toEqual(["B1", "S1", "S2"]);
    expect(skus({ categorias: ["no-existe"] })).toEqual([]);
  });

  it("se combina con búsqueda y stock", () => {
    const f = con({ categorias: ["c1"], texto: "A2" });
    expect(aplicarFiltros(ITEMS, f, { ahora: AHORA }).map((i) => i.sku)).toEqual(["A2"]);
    const g = con({ sinCategoria: true, disponibilidad: ["agotado"] });
    expect(aplicarFiltros(ITEMS, g, { ahora: AHORA }).map((i) => i.sku)).toEqual(["S2"]);
  });

  it("los conteos ignoran su propia faceta y respetan las demás", () => {
    const base = contarFacetas(ITEMS, FILTROS_INICIALES, AHORA);
    expect(base.categoria).toEqual({ c1: 2, c2: 1 });
    expect(base.sinCategoria).toBe(2);
    // Marcar c1 no cambia los conteos de categoría (se ignoran a sí mismos)...
    expect(contarFacetas(ITEMS, con({ categorias: ["c1"] }), AHORA).categoria).toEqual({ c1: 2, c2: 1 });
    // ...pero un filtro de stock sí los recorta.
    const agotado = contarFacetas(ITEMS, con({ disponibilidad: ["agotado"] }), AHORA);
    expect(agotado.categoria).toEqual({});
    expect(agotado.sinCategoria).toBe(1);
  });

  it("los conteos de otras facetas respetan la categoría", () => {
    const c = contarFacetas(ITEMS, con({ categorias: ["c1"] }), AHORA);
    expect(c.disponibilidad.normal).toBe(2);
    expect(c.estado.todos).toBe(2);
  });

  it("chips con nombre, quitar y limpiar", () => {
    const f = con({ categorias: ["c1"], sinCategoria: true });
    const chips = chipsActivos(f, String, (id) => (id === "c1" ? "Eléctrico" : id));
    expect(chips.map((c) => c.etiqueta)).toEqual(["Categoría: Eléctrico", "Categoría: Sin categoría"]);
    expect(cantidadFiltrosActivos(f)).toBe(2);
    expect(hayFiltros(f)).toBe(true);
    expect(quitarChip(f, "cat:c1")).toMatchObject({ categorias: [], sinCategoria: true });
    expect(quitarChip(f, "cat:sin")).toMatchObject({ categorias: ["c1"], sinCategoria: false });
  });
});

describe("filtro por categoría — URL", () => {
  it("lee ids y «sin»", () => {
    expect(leerCategoriasDeUrl("icat_a,icat_b,sin")).toEqual({ categorias: ["icat_a", "icat_b"], sinCategoria: true });
    expect(leerCategoriasDeUrl("sin")).toEqual({ categorias: [], sinCategoria: true });
  });

  it("valores inválidos, vacíos o repetidos se ignoran sin lanzar", () => {
    expect(leerCategoriasDeUrl(null)).toEqual({ categorias: [], sinCategoria: false });
    expect(leerCategoriasDeUrl("")).toEqual({ categorias: [], sinCategoria: false });
    expect(leerCategoriasDeUrl(",,<script>,a b,../x,icat_a,icat_a")).toEqual({ categorias: ["icat_a"], sinCategoria: false });
    expect(leerCategoriasDeUrl("x".repeat(500)).categorias).toEqual([]);
  });

  it("escribe y vuelve a leer lo mismo; sin filtro no hay parámetro", () => {
    const f = { categorias: ["icat_a", "icat_b"], sinCategoria: true };
    expect(valorUrlDeCategorias(f)).toBe("icat_a,icat_b,sin");
    expect(leerCategoriasDeUrl(valorUrlDeCategorias(f))).toEqual(f);
    expect(valorUrlDeCategorias({ categorias: [], sinCategoria: false })).toBeNull();
  });

  it("depurar quita los ids que ya no existen y conserva la identidad si nada cambia", () => {
    const f = con({ categorias: ["icat_a", "icat_borrada"], sinCategoria: true });
    const depurado = depurarCategorias(f, new Set(["icat_a"]));
    expect(depurado.categorias).toEqual(["icat_a"]);
    expect(depurado.sinCategoria).toBe(true);
    expect(depurarCategorias(depurado, new Set(["icat_a"]))).toBe(depurado);
    expect(depurarCategorias(f, new Set()).categorias).toEqual([]);
  });
});
