import { describe, expect, it } from "vitest";
import { esRangoMensual } from "@/lib/analytics";
import { armarPedidosPorMoneda, armarSeriePedidos, sumarSerie } from "@/server/analytics/pedidos";
import { comparacionEnPalabras, ejeCompacto, tamanoImporteImportante, trazoMini } from "@/components/results/resultados";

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

  it("la serie de la moneda del negocio suma exactamente sus tarjetas, con días negativos", () => {
    const series = armarSeriePedidos(
      {
        confirmado: [
          { bucket: "2026-12-01", currency: "MXN", totalMinor: 10_000 },
          { bucket: "2026-12-03", currency: "MXN", totalMinor: 4_000 },
          { bucket: "2026-12-01", currency: "USD", totalMinor: 9_000 },
        ],
        cancelado: [
          { bucket: "2026-12-03", currency: "MXN", totalMinor: 6_000, antesMinor: 6_000 },
        ],
        recibido: [
          { bucket: "2026-12-02", currency: "MXN", totalMinor: 3_000 },
          { bucket: "2026-12-03", currency: "MXN", totalMinor: 1_000 },
        ],
        devuelto: [
          { bucket: "2026-12-03", currency: "MXN", totalMinor: 5_000 },
        ],
      },
      "MXN",
      {
        dto: {
          from: "2026-12-01",
          to: "2026-12-03",
          previousFrom: "2026-11-28",
          previousTo: "2026-11-30",
          timezone: "America/Mexico_City",
          granularity: "day",
          days: 3,
        },
      }
    );
    expect(series).toEqual([
      { bucket: "2026-12-01", vendidoMinor: 10_000, cobradoMinor: 0 },
      { bucket: "2026-12-02", vendidoMinor: 0, cobradoMinor: 3_000 },
      { bucket: "2026-12-03", vendidoMinor: -2_000, cobradoMinor: -4_000 },
    ]);
    expect(sumarSerie(series, "vendidoMinor")).toBe(8_000);
    expect(sumarSerie(series, "cobradoMinor")).toBe(-1_000);
  });

  it("no compara con porcentajes cuando el anterior es cero o negativo y muestra negativos en eje y mini gráfica", () => {
    expect(comparacionEnPalabras({ current: 100, previous: 0 })).toBeNull();
    expect(comparacionEnPalabras({ current: 100, previous: -50 })).toBeNull();
    const cruza = comparacionEnPalabras({ current: -10, previous: 100 }, { formatoAnterior: (v) => `$${v}` });
    expect(cruza?.texto).toBe("antes $100");
    expect(cruza?.texto).not.toContain("%");
    expect(cruza?.direccion).toBe("sin");
    const p999 = comparacionEnPalabras({ current: 1099, previous: 100 }, { formatoAnterior: (v) => `$${v}` });
    expect(p999?.texto).toBe("999 % más · antes $100");
    const p1000 = comparacionEnPalabras({ current: 1100, previous: 100 }, { formatoAnterior: (v) => `$${v}` });
    expect(p1000?.texto).toBe("antes $100");
    expect(p1000?.texto).not.toContain("%");
    expect(p1000?.direccion).toBe("sin");
    const negativo = comparacionEnPalabras({ current: -50, previous: 100 }, { formatoAnterior: (v) => `$${v}` });
    expect(negativo?.texto).toBe("antes $100");
    expect(negativo?.texto).not.toContain("%");
    expect(tamanoImporteImportante(7)).toBe("text-[21px] sm:text-[27px]");
    expect(tamanoImporteImportante(10)).toBe("text-[21px] sm:text-[25px]");
    expect(tamanoImporteImportante(13)).toBe("text-[19px] sm:text-[21px]");
    expect(ejeCompacto(-12_000, true)).toBe("-$120");
    expect(ejeCompacto(12_000, true)).toBe("$120");
    const mini = trazoMini([-10, 5, -5]);
    expect(mini).not.toBeNull();
    expect(mini!.puntos[0]!.y).toBeGreaterThan(mini!.puntos[1]!.y);
    expect(trazoMini([-5, -10])).not.toBeNull();
  });

  it("reconoce solo un mes natural completo", () => {
    expect(esRangoMensual({ from: "2026-12-01", to: "2026-12-31" })).toBe(true);
    expect(esRangoMensual({ from: "2026-02-01", to: "2026-02-28" })).toBe(true);
    expect(esRangoMensual({ from: "2026-12-01", to: "2026-12-30" })).toBe(false);
    expect(esRangoMensual({ from: "2026-11-02", to: "2026-12-01" })).toBe(false);
  });
});
