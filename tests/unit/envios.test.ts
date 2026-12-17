import { describe, expect, it } from "vitest";
import { estadoDeEnvio, estadoDePago, esEnvio, repartirEnHojas, saldoDePedido, semanaDe } from "@/lib/envios";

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
});
