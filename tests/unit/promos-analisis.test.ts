import { describe, expect, it } from "vitest";
import {
  evaluarAvisosPromocion, paginarAnalisis, SUPUESTOS_ANALISIS,
  type ItemAnalisis, type PromoAnalisisConfig,
} from "@/lib/promos-analisis";
import { analisisPromoSchema } from "@/server/promos-http";
import { puedeAnalizarPromociones } from "@/server/promos-analisis";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";

const item = (id: string, priceMinor: number, costMinor: number | null, extra: Partial<ItemAnalisis> = {}): ItemAnalisis => ({
  id, sku: id, name: `Producto ${id}`, active: true, priceMinor, costMinor,
  familyId: null, categoryId: null, ...extra,
});

const config = (extra: Partial<PromoAnalisisConfig> = {}): PromoAnalisisConfig => ({
  kind: "percent", percentBps: 1000, appliesToAll: true,
  itemIds: [], familyIds: [], categoryIds: [],
  excludeItemIds: [], excludeFamilyIds: [], excludeCategoryIds: [],
  ...extra,
});

describe("117 — análisis previo de promoción (antes de IVA, consistente con motor)", () => {
  it("porcentaje con mitades hacia arriba en centavos: pérdida, margen cero y sano", () => {
    const r = evaluarAvisosPromocion({
      items: [
        item("A", 1005, 905), // 10 % = 100,5 → 101; neto 904 < 905
        item("B", 1005, 904), // neto 904 == costo 904 → margen cero
        item("C", 1005, 903), // neto 904 > 903 → sano
      ],
      familias: [], catalogCurrency: "MXN", config: config(),
    });
    expect(r.avisos.map((a) => [a.id, a.discountMinor, a.netBaseMinor, a.severity, a.differenceMinor])).toEqual([
      ["A", 101, 904, "perdida", -1],
      ["B", 101, 904, "margen_cero", 0],
    ]);
    expect(r.totalPerdida).toBe(1);
    expect(r.totalMargenCero).toBe(1);
    expect(r.totalElegibles).toBe(3);
  });

  it("respeta familias con descendencia, categorías directas y exclusiones prevalentes", () => {
    const familias = [
      { id: "pint", parentId: null }, { id: "int", parentId: "pint" }, { id: "ext", parentId: "int" },
    ];
    const cfg = config({
      appliesToAll: false, percentBps: 5000,
      familyIds: ["pint"], categoryIds: ["cat_ok"],
      excludeItemIds: ["E4"], excludeFamilyIds: ["int"], excludeCategoryIds: ["cat_no"],
    });
    const r = evaluarAvisosPromocion({
      items: [
        item("E1", 1000, 400, { familyId: "ext" }), // excluida por familia ancestro int
        item("E2", 1000, 600, { familyId: "ext" }), // excluido también
        item("E3", 1000, 400, { categoryId: "cat_ok" }), // incluida por categoría, 50 % → neto 500 > 400 sano
        item("E4", 1000, 600, { categoryId: "cat_ok" }), // excluido por artículo
        item("E5", 1000, 400, { categoryId: "cat_no" }), // excluido por categoría
        item("E6", 1000, 600, { familyId: "pint" }), // incluida por familia pint, 50 % → neto 500 < 600
      ],
      familias, catalogCurrency: "MXN", config: cfg,
    });
    expect(r.avisos.map((a) => a.id)).toEqual(["E6"]);
    expect(r.excluidosIndividuales).toEqual([{ id: "E4", sku: "E4", name: "Producto E4" }]);
    expect(r.totalElegibles).toBe(2); // E3 y E6
  });

  it("sin costo no estima ni bloquea; costo 0 es conocido y margen cero advierte", () => {
    const r = evaluarAvisosPromocion({
      items: [
        item("SIN", 1000, null),
        item("CERO_SANO", 1000, 0),
        item("CERO_CERO", 0, 0),
      ],
      familias: [], catalogCurrency: "MXN", config: config({ percentBps: 1000 }),
    });
    expect(r.totalSinCosto).toBe(1);
    expect(r.avisos.map((a) => [a.id, a.severity, a.differenceMinor])).toEqual([
      ["CERO_CERO", "margen_cero", 0],
    ]);
  });

  it("monto global y por línea son estimaciones con supuestos claros; el mínimo también", () => {
    const global = evaluarAvisosPromocion({
      items: [item("G", 400, 350)],
      familias: [], catalogCurrency: "MXN",
      config: config({ kind: "fixed", fixedValueMinor: 500, currency: "MXN", fixedScope: "global", minimumEligibleMinor: 100 }),
    });
    expect(global.avisos[0]).toMatchObject({
      discountMinor: 400, netBaseMinor: 0, differenceMinor: -350, estimated: true, severity: "perdida",
    });
    expect(global.avisos[0]!.assumptions).toEqual([
      SUPUESTOS_ANALISIS.monto_global, SUPUESTOS_ANALISIS.minimo,
    ]);
    expect(global.supuestos).toEqual([SUPUESTOS_ANALISIS.monto_global, SUPUESTOS_ANALISIS.minimo]);

    const linea = evaluarAvisosPromocion({
      items: [item("L", 1000, 600)],
      familias: [], catalogCurrency: "MXN",
      config: config({ kind: "fixed", fixedValueMinor: 500, currency: "MXN", fixedScope: "linea" }),
    });
    expect(linea.avisos[0]).toMatchObject({ discountMinor: 500, netBaseMinor: 500, differenceMinor: -100, estimated: true });
    expect(linea.avisos[0]!.assumptions).toEqual([SUPUESTOS_ANALISIS.monto_linea]);
  });

  it("explica cuando el precio normal ya estaba bajo costo y pagina sin duplicar", () => {
    const items = [
      item("A1", 800, 900), item("A2", 800, 900), item("A3", 800, 900),
    ];
    const cfg = config({ percentBps: 2000 });
    const r = evaluarAvisosPromocion({ items, familias: [], catalogCurrency: "MXN", config: cfg });
    expect(r.avisos.every((a) => a.priceBelowCostWithoutDiscount)).toBe(true);
    const p1 = paginarAnalisis(r, 1, 2);
    const p2 = paginarAnalisis(r, 2, 2);
    expect(p1.avisos.map((a) => a.id)).toEqual(["A1", "A2"]);
    expect(p1.siguiente).toBe(2);
    expect(p2.avisos.map((a) => a.id)).toEqual(["A3"]);
    expect(p2.siguiente).toBeNull();
  });

  it("moneda del fijo distinta a la del catálogo no estima", () => {
    const r = evaluarAvisosPromocion({
      items: [item("M", 1000, 900)],
      familias: [], catalogCurrency: "USD",
      config: config({ kind: "fixed", fixedValueMinor: 500, currency: "MXN", fixedScope: "global" }),
    });
    expect(r.sinEstimacion).toMatch(/otra moneda/);
    expect(r.avisos).toEqual([]);
    expect(r.totalElegibles).toBe(0);
  });

  it("Zod: acepta porcentaje y fijo válidos, rechaza campos extra y valores inválidos", () => {
    const base = {
      appliesToAll: true, itemIds: [], familyIds: [], categoryIds: [],
      excludeItemIds: [], excludeFamilyIds: [], excludeCategoryIds: [],
    };
    expect(analisisPromoSchema.safeParse({ ...base, kind: "percent", percentBps: 1000 }).success).toBe(true);
    expect(analisisPromoSchema.safeParse({ ...base, kind: "fixed", fixedValueMinor: 500, currency: "MXN", fixedScope: "linea" }).success).toBe(true);
    expect(analisisPromoSchema.safeParse({ ...base, kind: "percent", percentBps: 0 }).success).toBe(false);
    expect(analisisPromoSchema.safeParse({ ...base, kind: "fixed", fixedValueMinor: 500 }).success).toBe(false);
    expect(analisisPromoSchema.safeParse({ ...base, kind: "percent", percentBps: 1000, extra: 1 }).success).toBe(false);
  });

  it("permisos: exige gestionar y costos; legado owner/admin; ningún otro implícito", () => {
    const actor = (permitidos: string[] | null, role: string) => ({
      role, efectivos: permitidos === null ? null : ({ permitidos } as never),
    });
    expect(puedeAnalizarPromociones(actor(["promociones.gestionar", "inventario.costos"], "member"), "member")).toBe(true);
    expect(puedeAnalizarPromociones(actor(["promociones.gestionar"], "admin"), "admin")).toBe(false);
    expect(puedeAnalizarPromociones(actor(["inventario.costos"], "admin"), "admin")).toBe(false);
    expect(puedeAnalizarPromociones(actor(["promociones.gestionar", "inventario.costos"], "admin"), "admin")).toBe(true);
    expect(puedeAnalizarPromociones(actor(null, "owner"), "owner")).toBe(true);
    expect(puedeAnalizarPromociones(actor(null, "admin"), "admin")).toBe(true);
    expect(puedeAnalizarPromociones(actor(null, "member"), "member")).toBe(false);
    // Coincide con la combinación explícita usada en la página y la ruta.
    const a = actor(["promociones.gestionar", "inventario.costos"], "member");
    expect(permite(a, "promociones.gestionar", canConfigure(a.role)) && permite(a, "inventario.costos", canConfigure(a.role))).toBe(true);
  });
});
