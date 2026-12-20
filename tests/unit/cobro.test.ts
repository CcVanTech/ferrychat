import { describe, expect, it } from "vitest";
import { resumenDeCobro } from "@/lib/cobro";

describe("resumenDeCobro", () => {
  it("sin abonos queda pendiente con todo el saldo", () => {
    expect(resumenDeCobro(10000, [])).toEqual({ pagadoMinor: 0, saldoMinor: 10000, estado: "pendiente" });
  });
  it("un abono parcial deja el pedido abonado", () => {
    expect(resumenDeCobro(10000, [{ amountMinor: 2500 }])).toEqual({ pagadoMinor: 2500, saldoMinor: 7500, estado: "abonado" });
  });
  it("suma varios abonos y llega a pagado exacto", () => {
    expect(resumenDeCobro(10000, [{ amountMinor: 4000 }, { amountMinor: 6000 }])).toEqual({ pagadoMinor: 10000, saldoMinor: 0, estado: "pagado" });
  });
  it("un sobrepago deja saldo 0 y pagado, nunca negativo", () => {
    const r = resumenDeCobro(10000, [{ amountMinor: 12000 }]);
    expect(r.saldoMinor).toBe(0);
    expect(r.estado).toBe("pagado");
  });
  it("ignora los abonos anulados", () => {
    const r = resumenDeCobro(10000, [{ amountMinor: 10000, voidedAt: new Date() }, { amountMinor: 1000, voidedAt: null }]);
    expect(r).toEqual({ pagadoMinor: 1000, saldoMinor: 9000, estado: "abonado" });
  });
  it("anular el único abono devuelve el pedido a pendiente", () => {
    expect(resumenDeCobro(500, [{ amountMinor: 500, voidedAt: "2026-01-01T00:00:00Z" }]).estado).toBe("pendiente");
  });
  it("no cuenta importes inválidos", () => {
    const r = resumenDeCobro(10000, [
      { amountMinor: 0 }, { amountMinor: -50 }, { amountMinor: 10.5 }, { amountMinor: Number.NaN }, { amountMinor: Infinity },
      { amountMinor: "100" as unknown as number }, { amountMinor: 300 },
    ]);
    expect(r).toEqual({ pagadoMinor: 300, saldoMinor: 9700, estado: "abonado" });
  });
  it("un pedido de total 0 no se marca pagado por no deber nada", () => {
    expect(resumenDeCobro(0, []).estado).toBe("pendiente");
    expect(resumenDeCobro(-5, [{ amountMinor: 100 }]).saldoMinor).toBe(0);
  });
});
