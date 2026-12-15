import { describe, expect, it } from "vitest";
import { totalDeLinea, totalesDePedido } from "@/lib/pedidos";

const linea = (over: Partial<Parameters<typeof totalDeLinea>[0]> = {}) => ({
  quantity: 1,
  unitPriceMinor: 1000,
  taxRateBps: null,
  lineSubtotalMinor: 0,
  lineTaxMinor: 0,
  ...over,
});

describe("080 — totales de un pedido en borrador", () => {
  it("estima con el precio vigente del artículo, sin esperar al snapshot", () => {
    // El borrador guarda lineSubtotalMinor = 0 (todavía no hay snapshot). Si
    // la pantalla suma esos ceros, muestra USD 0.00 aunque el artículo cueste.
    const totales = totalesDePedido({
      estado: "borrador",
      lineas: [
        linea({ quantity: 2, unitPriceMinor: 1000, lineSubtotalMinor: 0 }),
        linea({ quantity: 1, unitPriceMinor: 500, taxRateBps: 1600 }),
      ],
    });
    expect(totales).toMatchObject({
      subtotalMinor: 2500,
      taxMinor: 80, // 16 % de 500 (solo el renglón con IVA)
      totalMinor: 2580,
      estimado: true,
      faltaPrecio: false,
      sinLineas: false,
    });
  });

  it("un renglón sin precio no inventa un total: lo marca como faltante", () => {
    const totales = totalesDePedido({
      estado: "borrador",
      lineas: [linea({ quantity: 2, unitPriceMinor: 1000 }), linea({ unitPriceMinor: null })],
    });
    expect(totales.subtotalMinor).toBe(2000);
    expect(totales.totalMinor).toBe(2000);
    expect(totales.faltaPrecio).toBe(true);
  });

  it("un precio de cero es un artículo gratis, no un precio faltante", () => {
    const totales = totalesDePedido({
      estado: "borrador",
      lineas: [linea({ unitPriceMinor: 0 })],
    });
    expect(totales).toMatchObject({
      subtotalMinor: 0,
      totalMinor: 0,
      faltaPrecio: false,
      estimado: true,
    });
  });

  it("sin líneas devuelve ceros y lo dice, sin romper la pantalla", () => {
    const totales = totalesDePedido({ estado: "borrador", lineas: [] });
    expect(totales).toMatchObject({
      subtotalMinor: 0,
      taxMinor: 0,
      totalMinor: 0,
      estimado: true,
      faltaPrecio: false,
      sinLineas: true,
    });
  });
});

describe("080 — totales de un pedido confirmado", () => {
  it("usa el snapshot congelado al confirmar, aunque el catálogo haya cambiado", () => {
    const totales = totalesDePedido({
      estado: "confirmado",
      lineas: [linea({ quantity: 2, unitPriceMinor: 999_999, lineSubtotalMinor: 2000, lineTaxMinor: 320 })],
      snapshot: { subtotalMinor: 2000, taxMinor: 320, totalMinor: 2320 },
    });
    expect(totales).toMatchObject({
      subtotalMinor: 2000,
      taxMinor: 320,
      totalMinor: 2320,
      estimado: false,
      faltaPrecio: false,
      sinLineas: false,
    });
  });

  it("sin snapshot explícito suma los renglones ya congelados", () => {
    const totales = totalesDePedido({
      estado: "entregado",
      lineas: [
        linea({ quantity: 2, lineSubtotalMinor: 2000, lineTaxMinor: 320 }),
        linea({ quantity: 1, lineSubtotalMinor: 500, lineTaxMinor: 0 }),
      ],
    });
    expect(totales).toMatchObject({
      subtotalMinor: 2500,
      taxMinor: 320,
      totalMinor: 2820,
      estimado: false,
    });
  });
});

describe("080 — total de un renglón", () => {
  it("en borrador calcula precio vigente × cantidad + IVA", () => {
    expect(totalDeLinea(linea({ quantity: 3, unitPriceMinor: 1000, taxRateBps: 1600 }), "borrador")).toBe(3480);
  });

  it("confirmado usa el snapshot del renglón", () => {
    expect(
      totalDeLinea(linea({ quantity: 3, unitPriceMinor: 999, lineSubtotalMinor: 3000, lineTaxMinor: 480 }), "confirmado")
    ).toBe(3480);
  });

  it("sin precio en borrador no hay total que enseñar", () => {
    expect(totalDeLinea(linea({ unitPriceMinor: null }), "borrador")).toBeNull();
  });
});
