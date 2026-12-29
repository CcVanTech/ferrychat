import { describe, expect, it } from "vitest";
import {
  codigoPromoValido, cotizarPromo, familiasCubiertas, ivaMitadArriba, normalizarCodigo,
  parsearPorcentajeABps, repartirDescuento, textoPorcentajeDeBps,
  type LineaParaPromo, type PromoParaCotizar,
} from "@/lib/promos";
import {
  estadoDeVentana, finExclusivoDelDiaLocal, inicioDelDiaLocal, zonaEfectiva,
} from "@/lib/promos-fechas";

const linea = (
  inventoryItemId: string,
  base: number,
  extra: Partial<LineaParaPromo> = {},
): LineaParaPromo => ({
  lineId: `line_${inventoryItemId}`,
  inventoryItemId,
  quantity: 1,
  unitPriceMinor: base,
  taxRateBps: null,
  familyId: null,
  ...extra,
});

const promo = (extra: Partial<PromoParaCotizar> = {}): PromoParaCotizar => ({
  id: "prm_test",
  code: "OBRA10",
  kind: "percent",
  percentBps: 1000,
  fixedValueMinor: null,
  currency: null,
  appliesToAll: true,
  itemIds: [],
  familyIds: [],
  active: true,
  validFrom: null,
  validTo: null,
  timeZone: "UTC",
  maxUses: null,
  uses: 0,
  ...extra,
});

const AHORA = new Date("2026-12-21T12:00:00.000Z");

function cotizar(
  extra: Partial<PromoParaCotizar>,
  lineas: LineaParaPromo[],
  currency = "USD",
  familias: ReadonlyArray<{ id: string; parentId: string | null }> = [],
) {
  return cotizarPromo({ promo: promo(extra), lineas, currency, ahora: AHORA, familias });
}

describe("094 — código, porcentaje y familias", () => {
  it("normaliza el código (sin espacios y en mayúsculas) y valida 2–30", () => {
    expect(normalizarCodigo(" obra 10 ")).toBe("OBRA10");
    expect(codigoPromoValido("OBRA10")).toBe(true);
    expect(codigoPromoValido("A")).toBe(false);
    expect(codigoPromoValido("X".repeat(31))).toBe(false);
    expect(codigoPromoValido("CON ESPACIO")).toBe(false);
    expect(codigoPromoValido("CODIGO_2-OK")).toBe(true);
  });

  it("porcentaje: hasta dos decimales, > 0 y ≤ 100 %", () => {
    expect(parsearPorcentajeABps("10")).toBe(1000);
    expect(parsearPorcentajeABps("12,5")).toBe(1250);
    expect(parsearPorcentajeABps("0.01")).toBe(1);
    expect(parsearPorcentajeABps("100")).toBe(10_000);
    expect(parsearPorcentajeABps("100.01")).toBeNull();
    expect(parsearPorcentajeABps("0")).toBeNull();
    expect(parsearPorcentajeABps("-1")).toBeNull();
    expect(parsearPorcentajeABps("10.123")).toBeNull();
    expect(textoPorcentajeDeBps(1250)).toBe("12,5 %");
  });

  it("un nodo cubre su descendencia a 6 niveles y no ancestros ni ramas hermanas", () => {
    const familias = [
      { id: "raiz", parentId: null },
      { id: "pintura", parentId: "raiz" },
      { id: "interior", parentId: "pintura" },
      { id: "muros", parentId: "interior" },
      { id: "lavable", parentId: "muros" },
      { id: "sexto", parentId: "lavable" },
      { id: "hermana", parentId: "raiz" },
    ];
    const cubiertas = familiasCubiertas(familias, ["interior"]);
    expect([...cubiertas].sort()).toEqual(["interior", "lavable", "muros", "sexto"]);
    expect(cubiertas.has("pintura")).toBe(false);
    expect(cubiertas.has("raiz")).toBe(false);
    expect(cubiertas.has("hermana")).toBe(false);

    const lineas = [
      linea("lavable", 1000, { familyId: "lavable" }),
      linea("sexto", 2000, { familyId: "sexto" }),
      linea("hermana", 3000, { familyId: "hermana" }),
      linea("sin-familia", 4000),
      linea("raiz", 5000, { familyId: "raiz" }),
    ];
    const r = cotizar({ appliesToAll: false, familyIds: ["interior"], itemIds: ["sin-familia"] }, lineas, "USD", familias);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines.map((l) => l.eligible)).toEqual([true, true, false, true, false]);
    expect(r.discountMinor).toBe(100 + 200 + 400);
    expect(r.totalMinor).toBe(15_000 - 700);
  });

  it("un producto cubierto por producto y familia se descuenta una sola vez; el orden no lo duplica", () => {
    const familias = [
      { id: "pintura", parentId: null },
      { id: "interior", parentId: "pintura" },
      { id: "lavable", parentId: "interior" },
    ];
    const r = cotizar(
      { appliesToAll: false, familyIds: ["pintura", "interior"], itemIds: ["sku-lavable"] },
      [linea("sku-lavable", 10_000, { familyId: "lavable" })],
      "USD", familias,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.discountMinor).toBe(1000);
  });

  it("familiasCubiertas tolera ciclos y nodos inexistentes sin colgarse", () => {
    const familias = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
    ];
    expect([...familiasCubiertas(familias, ["a"])].sort()).toEqual(["a", "b"]);
    expect([...familiasCubiertas(familias, ["no-existe"])]).toEqual(["no-existe"]);
  });
});

describe("094 — importes referenciales del guion (unidades menores)", () => {
  it("P-05: 10 % sobre 2 960 + 4 440 = 296 + 444, y solo la segunda = 444", () => {
    const r = cotizar({}, [linea("a", 2960), linea("b", 4440)]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lines.map((l) => l.discountMinor)).toEqual([296, 444]);
      expect(r.discountMinor).toBe(740);
      expect(r.totalMinor).toBe(7400 - 740);
    }
    const solo = cotizar({ appliesToAll: false, itemIds: ["b"] }, [linea("a", 2960), linea("b", 4440)]);
    expect(solo.ok).toBe(true);
    if (solo.ok) {
      expect(solo.lines.map((l) => l.discountMinor)).toEqual([0, 444]);
      expect(solo.discountMinor).toBe(444);
    }
  });

  it("P-06: fijo 3,33 sobre bases 1001 (16 %), 500 (0 %) y 499 no elegible", () => {
    // lineId por defecto usa inventoryItemId y el empate al centésimo no ocurre aquí.
    const lineas = [
      linea("lin-1001", 1001, { taxRateBps: 1600 }),
      linea("lin-500", 500, { taxRateBps: 0 }),
      linea("lin-499", 499, { taxRateBps: 1600 }),
    ];
    const r = cotizar({ kind: "fixed", fixedValueMinor: 333, currency: "MXN", appliesToAll: false, itemIds: ["lin-1001", "lin-500"] }, lineas, "MXN");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines.map((l) => l.discountMinor)).toEqual([222, 111, 0]);
    expect(r.lines.map((l) => l.netBaseMinor)).toEqual([779, 389, 499]);
    expect(r.lines.map((l) => l.taxMinor)).toEqual([125, 0, 80]);
    expect(r).toMatchObject({ subtotalMinor: 2000, discountMinor: 333, taxMinor: 205, totalMinor: 1872 });
  });

  it("P-07: fijo 101 sobre 100/1/1 = 99/1/1 con base cero al final y mitad de centavo en IVA", () => {
    const r = cotizar({ kind: "fixed", fixedValueMinor: 101, currency: "MXN", appliesToAll: true }, [
      linea("a", 100), linea("b", 1), linea("c", 1), linea("z", 0),
    ], "MXN");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lines.map((l) => l.discountMinor)).toEqual([99, 1, 1, 0]);
      expect(r.lines.every((l) => l.discountMinor <= l.baseMinor)).toBe(true);
    }
    expect(ivaMitadArriba(25, 1000)).toBe(3);
    expect(ivaMitadArriba(50, 1000)).toBe(5);
    expect(ivaMitadArriba(49, 1000)).toBe(5);
    expect(ivaMitadArriba(10, 0)).toBe(0);
    expect(ivaMitadArriba(10, null)).toBe(0);
  });

  it("P-07: 50 % sobre dos líneas de base 1 no parte el centavo y desempata por item estable", () => {
    const uno = cotizar({ percentBps: 5000 }, [
      linea("b", 1, { taxRateBps: 1600 }), linea("a", 1, { taxRateBps: 0 }),
    ]);
    const otro = cotizar({ percentBps: 5000 }, [
      linea("a", 1, { taxRateBps: 0 }), linea("b", 1, { taxRateBps: 1600 }),
    ]);
    expect(uno.ok && otro.ok).toBe(true);
    if (!uno.ok || !otro.ok) return;
    expect(uno.discountMinor).toBe(1);
    expect(uno.lines.map((l) => [l.inventoryItemId, l.discountMinor])).toEqual([["b", 0], ["a", 1]]);
    expect(otro.lines.map((l) => [l.inventoryItemId, l.discountMinor])).toEqual([["a", 1], ["b", 0]]);
    expect(uno.huella).toBe(otro.huella);
  });

  it("P-08: fijo en otra moneda no aplica; fijo mayor/igual/menor que la base elegible se limita", () => {
    expect(cotizar({ kind: "fixed", fixedValueMinor: 500, currency: "MXN" }, [linea("a", 500)], "USD"))
      .toMatchObject({ ok: false, motivo: "moneda_incompatible" });
    const justo = cotizar({ kind: "fixed", fixedValueMinor: 500, currency: "MXN" }, [linea("a", 500)], "MXN");
    expect(justo.ok && justo.discountMinor === 500 && justo.totalMinor === 0 && justo.taxMinor === 0).toBe(true);
    const exceso = cotizar({ kind: "fixed", fixedValueMinor: 500, currency: "MXN" }, [linea("a", 499)], "MXN");
    expect(exceso.ok && exceso.discountMinor === 499 && exceso.totalMinor === 0).toBe(true);
    const menor = cotizar({ kind: "fixed", fixedValueMinor: 500, currency: "MXN" }, [linea("a", 501)], "MXN");
    expect(menor.ok && menor.discountMinor === 500 && menor.lines[0]!.netBaseMinor === 1).toBe(true);
    const noElegible = cotizar(
      { kind: "fixed", fixedValueMinor: 500, currency: "MXN", appliesToAll: false, itemIds: ["x"] },
      [linea("a", 1000)], "MXN",
    );
    expect(noElegible).toMatchObject({ ok: false, motivo: "sin_lineas_elegibles" });
  });

  it("sin líneas, bases cero, descuento efectivo cero y fijo no generan canje", () => {
    expect(cotizar({}, [])).toMatchObject({ ok: false, motivo: "sin_lineas" });
    expect(cotizar({}, [linea("a", 0)])).toMatchObject({ ok: false, motivo: "sin_beneficio" });
    expect(cotizar({ percentBps: 100 }, [linea("a", 49)])).toMatchObject({ ok: false, motivo: "sin_beneficio" });
    expect(cotizar({ kind: "fixed", fixedValueMinor: 100, currency: "USD", appliesToAll: false, itemIds: ["a"] }, [linea("a", 0)]))
      .toMatchObject({ ok: false, motivo: "sin_beneficio" });
  });

  it("repartirDescuento es exacto, respeta el tope por línea y usa orden estable", () => {
    const lineas = [linea("c", 5), linea("a", 5), linea("b", 5)];
    const d = repartirDescuento(lineas, [true, true, true], [5, 5, 5], 10);
    expect(d).toEqual([3, 4, 3]);
    expect(d.reduce((s, x) => s + x, 0)).toBe(10);
  });
});

describe("094 — vigencia por zona y cupo", () => {
  it("inicio incluido y fin excluido en la zona explícita (UTC y Nueva York)", () => {
    const p = { validFrom: "2026-12-21", validTo: "2026-12-21", timeZone: "UTC" };
    expect(estadoDeVentana(p, new Date("2026-12-20T23:59:59.999Z"))).toBe("aun_no");
    expect(estadoDeVentana(p, new Date("2026-12-21T00:00:00.000Z"))).toBeNull();
    expect(estadoDeVentana(p, new Date("2026-12-21T23:59:59.999Z"))).toBeNull();
    expect(estadoDeVentana(p, new Date("2026-12-22T00:00:00.000Z"))).toBe("vencida");

    const ny = { validFrom: "2026-12-21", validTo: "2026-12-21", timeZone: "America/New_York" };
    // UTC-5 en diciembre: la ventana empieza a las 05:00Z y termina a las 05:00Z del día 22.
    expect(estadoDeVentana(ny, new Date("2026-12-21T04:59:59.999Z"))).toBe("aun_no");
    expect(estadoDeVentana(ny, new Date("2026-12-21T05:00:00.000Z"))).toBeNull();
    expect(estadoDeVentana(ny, new Date("2026-12-22T04:59:59.999Z"))).toBeNull();
    expect(estadoDeVentana(ny, new Date("2026-12-22T05:00:00.000Z"))).toBe("vencida");
  });

  it("el cambio de horario de verano mueve la medianoche local sin usar la zona del proceso", () => {
    // 8 mar 2026: Nueva York pasa a UTC-4 a las 2:00; el día local empieza 05:00Z y el siguiente 04:00Z.
    expect(inicioDelDiaLocal("2026-03-08", "America/New_York")).toBe(Date.parse("2026-03-08T05:00:00.000Z"));
    expect(finExclusivoDelDiaLocal("2026-03-08", "America/New_York")).toBe(Date.parse("2026-03-09T04:00:00.000Z"));
    // 1 nov 2026: vuelve a UTC-5; el día 1 empieza 04:00Z y el 2 a las 05:00Z.
    expect(inicioDelDiaLocal("2026-11-01", "America/New_York")).toBe(Date.parse("2026-11-01T04:00:00.000Z"));
    expect(finExclusivoDelDiaLocal("2026-11-01", "America/New_York")).toBe(Date.parse("2026-11-02T05:00:00.000Z"));
    expect(zonaEfectiva("Zona/Inventada")).toBe("UTC");
    expect(cotizar({ validTo: "2026-12-21", timeZone: "America/New_York" }, [linea("a", 1000)])).toMatchObject({ ok: true });
  });

  it("pausa, futuro, vencimiento y agotado se rechazan con su motivo", () => {
    const lineas = [linea("a", 1000)];
    expect(cotizar({ active: false }, lineas)).toMatchObject({ ok: false, motivo: "pausada" });
    expect(cotizar({ validFrom: "2026-12-22", timeZone: "UTC" }, lineas)).toMatchObject({ ok: false, motivo: "aun_no" });
    expect(cotizar({ validTo: "2026-12-20", timeZone: "UTC" }, lineas)).toMatchObject({ ok: false, motivo: "vencida" });
    expect(cotizar({ maxUses: 1, uses: 1 }, lineas)).toMatchObject({ ok: false, motivo: "agotado" });
    expect(cotizar({ maxUses: 0, uses: 0 }, lineas)).toMatchObject({ ok: false, motivo: "agotado" });
    expect(cotizar({ maxUses: 2, uses: 1 }, lineas).ok).toBe(true);
  });
});
