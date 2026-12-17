import { describe, expect, it } from "vitest";
import { cuadricula, escalaDe, medidasDe, estadoDeEnvio, estadoDePago, esEnvio, repartirEnHojas, saldoDePedido, semanaDe } from "@/lib/envios";

const p = (status: string, paid = 0, total = 1000, extra = {}) => ({ status, totalMinor: total, paidMinor: paid, deliveryType: "domicilio", shipDate: null, shipmentState: null, ...extra });

describe("envíos", () => {
  it("«En camino» manda hasta que se entrega", () => {
    expect(estadoDeEnvio(p("confirmado"))).toBe("pendiente");
    expect(estadoDeEnvio(p("preparando"))).toBe("preparando");
    expect(estadoDeEnvio(p("preparando", 0, 1, { shipmentState: "en_camino" }))).toBe("en_camino");
    expect(estadoDeEnvio(p("entregado", 0, 1, { shipmentState: "en_camino" }))).toBe("entregado");
  });
  it("solo los pedidos a domicilio ya confirmados son envíos", () => {
    expect(esEnvio(p("borrador"))).toBe(false);
    expect(esEnvio(p("cancelado"))).toBe(false);
    expect(esEnvio(p("confirmado", 0, 1, { deliveryType: "retiro" }))).toBe(false);
    expect(esEnvio(p("confirmado"))).toBe(true);
  });
  it("calcula saldo y estado de pago", () => {
    expect(saldoDePedido(p("confirmado", 400))).toBe(600);
    expect(saldoDePedido(p("borrador", 0))).toBe(0);
    expect(estadoDePago(p("confirmado"))).toBe("sin_pagar");
    expect(estadoDePago(p("confirmado", 400))).toBe("abono");
    expect(estadoDePago(p("entregado", 1000))).toBe("completo");
    expect(estadoDePago(p("cancelado"))).toBe("nada");
  });
  it("la semana va de lunes a domingo", () => {
    const s = semanaDe(new Date(2026, 11, 17));
    expect(s.map((d) => d.corto)).toEqual(["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]);
    expect(s[0]!.fecha).toBe("2026-12-14");
    expect(s[6]!.fecha).toBe("2026-12-20");
    expect(semanaDe(new Date(2026, 11, 17), 1)[0]!.fecha).toBe("2026-12-21");
  });
  it("reparte etiquetas en hojas, con casillas vacías al inicio", () => {
    expect(repartirEnHojas([1, 2, 3], 8)).toEqual([[1, 2, 3]]);
    expect(repartirEnHojas([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(repartirEnHojas([1, 2], 4, 3)).toEqual([[null, null, null, 1], [2]]);
  });
  it("la cuadrícula del A4 va de 4 a 16", () => {
    expect(cuadricula(4)).toEqual({ columnas: 2, filas: 2, porHoja: 4 });
    expect(cuadricula(8)).toEqual({ columnas: 2, filas: 4, porHoja: 8 });
    expect(cuadricula(16)).toEqual({ columnas: 4, filas: 4, porHoja: 16 });
    expect(cuadricula(2).porHoja).toBe(4);
    expect(cuadricula(40).porHoja).toBe(16);
    for (let n = 4; n <= 16; n++) { const c = cuadricula(n); expect(c.columnas * c.filas).toBeGreaterThanOrEqual(n); }
  });
  it("mide cada etiqueta y reduce el texto con el tamaño", () => {
    const m = medidasDe("a4", 16);
    expect(m.anchoMm).toBe(52.5);
    expect(m.altoMm).toBeCloseTo(74.25);
    expect(escalaDe(52.5, 74.25)).toBeLessThan(escalaDe(105, 74.25));
    expect(escalaDe(100, 150)).toBe(1);
  });
});
