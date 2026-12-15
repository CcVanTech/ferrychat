import { describe, expect, it } from "vitest";
import { aCentavos, rechazoDeAbono, resumenDeCobro } from "@/lib/cobro";

const ab = (amountMinor: number, voidedAt: Date | null = null) => ({ amountMinor, voidedAt });

describe("resumen de cobro", () => {
  it("sin abonos: pendiente con todo el saldo", () => {
    expect(resumenDeCobro(11050, [])).toEqual({ totalMinor: 11050, pagadoMinor: 0, saldoMinor: 11050, estado: "pendiente" });
  });
  it("abono parcial: suma y deja saldo", () => {
    expect(resumenDeCobro(11050, [ab(5000), ab(1050)])).toMatchObject({ pagadoMinor: 6050, saldoMinor: 5000, estado: "abono" });
  });
  it("pagado cuando el saldo llega a cero", () => {
    expect(resumenDeCobro(11050, [ab(11050)])).toMatchObject({ saldoMinor: 0, estado: "pagado" });
  });
  it("un abono anulado no cuenta", () => {
    expect(resumenDeCobro(1000, [ab(1000, new Date())])).toMatchObject({ pagadoMinor: 0, estado: "pendiente" });
  });
  it("un pedido de total cero no queda 'pagado' sin abonos", () => {
    expect(resumenDeCobro(0, []).estado).toBe("pendiente");
  });
});

describe("rechazo de abono", () => {
  const r = resumenDeCobro(10000, [ab(4000)]);
  it("acepta un abono dentro del saldo, incluso el saldo exacto", () => {
    expect(rechazoDeAbono("confirmado", r, 6000)).toBeNull();
    expect(rechazoDeAbono("entregado", r, 1)).toBeNull();
  });
  it("rechaza cero, negativos, decimales y NaN", () => {
    for (const m of [0, -5, 1.5, Number.NaN]) expect(rechazoDeAbono("confirmado", r, m)).toBe("monto_invalido");
  });
  it("rechaza lo que supera el saldo", () => {
    expect(rechazoDeAbono("confirmado", r, 6001)).toBe("supera_saldo");
  });
  it("no cobra pedidos en borrador ni cancelados", () => {
    expect(rechazoDeAbono("borrador", r, 100)).toBe("pedido_sin_confirmar");
    expect(rechazoDeAbono("cancelado", r, 100)).toBe("pedido_cancelado");
  });
});

describe("texto a centavos", () => {
  it("acepta coma o punto, uno o dos decimales", () => {
    expect(aCentavos("12,50")).toBe(1250);
    expect(aCentavos("12.5")).toBe(1250);
    expect(aCentavos("8")).toBe(800);
    expect(aCentavos(" 0,05 ")).toBe(5);
  });
  it("rechaza texto, negativos y más de dos decimales", () => {
    for (const t of ["", "abc", "-3", "1,234", "1,2,3", "$5"]) expect(aCentavos(t)).toBeNull();
  });
});
