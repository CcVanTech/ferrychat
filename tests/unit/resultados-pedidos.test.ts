import { describe, expect, it } from "vitest";
import { esRangoMensual } from "@/lib/analytics";
import { armarPedidosPorMoneda, armarSeriePedidos, sumarSerie } from "@/server/analytics/pedidos";
import { armarDeudores, armarFormasDePago, armarProductos } from "@/server/analytics/pedidos-detalle";
import { comparacionEnPalabras, importeResultados, tamanoImporteImportante, trazoMini } from "@/components/results/resultados";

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
        porDevolver: [{ currency: "MXN", totalMinor: 1_500 }],
      },
      "MXN",
      undefined,
      { deudores: [{ currency: "USD", totalMinor: 2000, contactId: null, name: null, saldoMinor: 2000,
        ultimoPedidoAt: "2026-12-01T00:00:00.000Z", totalClientes: 0, pedidosConSaldo: 1 }] }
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

  it("divide entre pedidos netos, también para la comparación, y deja sin ticket las bases inválidas", () => {
    const [mxn, eur, usd] = armarPedidosPorMoneda({
      confirmado: [{ currency: "MXN", totalMinor: 1301, n: 3 }, { currency: "USD", totalMinor: 500, n: 1 }],
      cancelado: [
        { currency: "MXN", totalMinor: 300, antesMinor: 300, n: 1 },
        { currency: "USD", totalMinor: 100, antesMinor: 100, n: 1 },
        { currency: "EUR", totalMinor: 50, antesMinor: 50, n: 1 },
      ],
      recibido: [{ currency: "USD", totalMinor: 400, n: 2, method: "tarjeta" }],
      devuelto: [], porDevolver: [],
    }, "MXN", new Map([["MXN", { vendidoMinor: 12_500, pedidosNetos: 10, cobradoMinor: 100 }]]));
    expect(mxn).toMatchObject({ pedidosConfirmados: 3, pedidosCancelados: 1, pedidosNetos: 2, ticketPromedioMinor: 501, ticketPromedioAnteriorMinor: 1250 });
    expect(eur).toMatchObject({ vendidoMinor: -50, pedidosNetos: -1, ticketPromedioMinor: null });
    expect(usd).toMatchObject({ pagosRecibidos: 2, ticketPromedioMinor: null, ticketPromedioAnteriorMinor: null, formasDePago: [{ key: "tarjeta", label: "Tarjeta", totalMinor: 400 }] });
  });

  it("limita las formas de pago sin perder importe, etiquetas vigentes ni nombres de claves retiradas", () => {
    const formas = armarFormasDePago([
      { key: "tarjeta", totalMinor: 10 }, { key: "tarjeta", totalMinor: 10 },
      { key: "vale_antiguo", totalMinor: 15 }, { key: "efectivo", totalMinor: 7 },
      { key: "transferencia", totalMinor: 4 }, { key: "cheque", totalMinor: 2 }, { key: "otro", totalMinor: 1 },
    ], [{ key: "tarjeta", label: "Datáfono", active: false }]);
    expect(formas.map((f) => [f.label, f.totalMinor])).toEqual([
      ["Datáfono", 20], ["Vale antiguo", 15], ["Efectivo", 7], ["Transferencia", 4], ["Otras", 3],
    ]);
    expect(armarFormasDePago([], [])).toEqual([]);
  });

  it("cuadra los productos con Otros incluso negativo y los deudores con saldos no listados", () => {
    const productos = armarProductos(Array.from({ length: 8 }, (_, i) => ({ key: `${i}`, label: `Producto ${i}`, totalMinor: i - 1 })), 18);
    expect(productos.map((p) => p.totalMinor)).toEqual([6, 5, 4, 3, 2, -2]);
    expect(armarProductos([], 0)).toEqual([]);
    const clientes = Array.from({ length: 7 }, (_, i) => ({
      contactId: i === 6 ? null : `ct_${i}`, name: "Cliente", saldoMinor: 10,
      ultimoPedidoAt: "2026-12-01T00:00:00.000Z", totalMinor: 70, totalClientes: 6, pedidosConSaldo: 9,
    }));
    expect(armarDeudores(clientes)).toMatchObject({ totalClientes: 6, otrosMinor: 20 });
    expect(armarDeudores(clientes).clientes).toHaveLength(5);
    expect(armarDeudores([])).toEqual({ totalClientes: 0, otrosMinor: 0, clientes: [] });
  });

  it("permite Vendido y Cobrado negativos y suma filas repetidas sin perder exactitud", () => {
    const [mxn] = armarPedidosPorMoneda(
      {
        confirmado: [],
        cancelado: [{ currency: "MXN", totalMinor: 9_000, antesMinor: 9_000 }],
        recibido: [{ currency: "MXN", totalMinor: 500 }],
        devuelto: [{ currency: "MXN", totalMinor: 2_500 }],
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
    expect(importeResultados(-12_000, "USD")).toBe("USD\u00a0-120.00");
    expect(importeResultados(12_000, "USD")).toBe("USD\u00a0120.00");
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
