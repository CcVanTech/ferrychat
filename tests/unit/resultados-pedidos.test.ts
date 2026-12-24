import { describe, expect, it } from "vitest";
import { esRangoMensual } from "@/lib/analytics";
import { armarPedidosPorMoneda } from "@/server/analytics/pedidos";

describe("#14 · Resultados — aritmética de pedidos por moneda", () => {
  it("calcula Vendido y Cobrado, deja la moneda del negocio primero y no suma monedas", () => {
    const monedas = armarPedidosPorMoneda(
      {
        confirmado: [
          { currency: "MXN", totalMinor: 10_000 },
          { currency: "USD", totalMinor: 5_000 },
        ],
        cancelado: [{ currency: "MXN", totalMinor: 4_000, antesMinor: 4_000 }],
        recibido: [{ currency: "MXN", totalMinor: 3_000 }],
        devuelto: [{ currency: "MXN", totalMinor: 1_000 }],
        porCobrar: [{ currency: "USD", totalMinor: 2_000 }],
        porDevolver: [{ currency: "MXN", totalMinor: 1_500 }],
      },
      "MXN"
    );

    expect(monedas.map((m) => m.currency)).toEqual(["MXN", "USD"]);
    expect(monedas[0]).toMatchObject({
      currency: "MXN",
      vendidoMinor: 6_000,
      confirmadoMinor: 10_000,
      canceladoMinor: 4_000,
      canceladoAntesMinor: 4_000,
      cobradoMinor: 2_000,
      recibidoMinor: 3_000,
      devueltoMinor: 1_000,
      porDevolverMinor: 1_500,
      porCobrarMinor: 0,
    });
    expect(monedas[1]).toMatchObject({
      currency: "USD",
      vendidoMinor: 5_000,
      cobradoMinor: 0,
      porCobrarMinor: 2_000,
    });
  });

  it("permite Vendido y Cobrado negativos y suma filas repetidas sin perder exactitud", () => {
    const [mxn] = armarPedidosPorMoneda(
      {
        confirmado: [],
        cancelado: [{ currency: "MXN", totalMinor: 9_000, antesMinor: 9_000 }],
        recibido: [{ currency: "MXN", totalMinor: 500 }],
        devuelto: [{ currency: "MXN", totalMinor: 2_500 }],
        porCobrar: [],
        porDevolver: [],
      },
      "MXN"
    );
    expect(mxn?.vendidoMinor).toBe(-9_000);
    expect(mxn?.cobradoMinor).toBe(-2_000);
  });

  it("reconoce solo un mes natural completo", () => {
    expect(esRangoMensual({ from: "2026-12-01", to: "2026-12-31" })).toBe(true);
    expect(esRangoMensual({ from: "2026-02-01", to: "2026-02-28" })).toBe(true);
    expect(esRangoMensual({ from: "2026-12-01", to: "2026-12-30" })).toBe(false);
    expect(esRangoMensual({ from: "2026-11-02", to: "2026-12-01" })).toBe(false);
  });
});
