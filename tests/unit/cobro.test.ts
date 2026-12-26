import { describe, expect, it } from "vitest";
import { causaSinAbono, pagoEnLista, registrarAbonoSchema, resumenDeCobro, TOLERANCIA_RELOJ_MS } from "@/lib/cobro";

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

describe("pagoEnLista (P2-2: «Pago y saldo» solo donde se cobra)", () => {
  const cobro = (pagadoMinor: number, saldoMinor: number, estado: "pendiente" | "abonado" | "pagado") => ({ pagadoMinor, saldoMinor, estado });
  it("muestra el estado de pago en Confirmado, Preparando y Entregado", () => {
    for (const e of ["confirmado", "preparando", "entregado"]) {
      expect(pagoEnLista(e, cobro(0, 1000, "pendiente"))).toEqual({ tipo: "cobro", cobro: cobro(0, 1000, "pendiente") });
    }
  });
  it("no muestra nada en un borrador, aunque tenga un cobro por defecto", () => {
    expect(pagoEnLista("borrador", cobro(0, 0, "pendiente"))).toBeNull();
  });
  it("un cancelado dice cuánto quedó registrado y, sin abonos, no dice nada", () => {
    expect(pagoEnLista("cancelado", cobro(8700, 0, "abonado"))).toEqual({ tipo: "cancelado", pagadoMinor: 8700 });
    expect(pagoEnLista("cancelado", cobro(0, 0, "pendiente"))).toBeNull();
  });
});

describe("causaSinAbono (P2-4: el pie de Cobro explica por qué no se abona)", () => {
  const pend = { pagadoMinor: 0, saldoMinor: 500, estado: "pendiente" as const };
  const pagado = { pagadoMinor: 500, saldoMinor: 0, estado: "pagado" as const };
  it("permite abonar con saldo, método activo y estado de cobro", () => {
    expect(causaSinAbono("confirmado", pend, true)).toBeNull();
  });
  it("explica borrador, cancelado, pagado y sin formas de pago activas", () => {
    expect(causaSinAbono("borrador", pend, true)).toBe("Confirma el pedido para registrar abonos.");
    expect(causaSinAbono("cancelado", pend, true)).toMatch(/cancelado/i);
    expect(causaSinAbono("entregado", pagado, true)).toBe("Pedido pagado: no admite nuevos abonos.");
    expect(causaSinAbono("confirmado", pend, false)).toMatch(/formas de pago activas/);
  });
});

describe("paidAt (P3-6)", () => {
  const base = { amountMinor: 100, method: "efectivo" };
  it("acepta ahora y un reloj de cliente apenas adelantado", () => {
    expect(registrarAbonoSchema.safeParse({ ...base, paidAt: new Date().toISOString() }).success).toBe(true);
    expect(registrarAbonoSchema.safeParse({ ...base, paidAt: new Date(Date.now() + 60_000).toISOString() }).success).toBe(true);
  });
  it("rechaza fechas futuras con un mensaje claro", () => {
    const r = registrarAbonoSchema.safeParse({ ...base, paidAt: "2099-01-01T00:00:00Z" });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("no puede ser futura");
    expect(registrarAbonoSchema.safeParse({ ...base, paidAt: new Date(Date.now() + 2 * TOLERANCIA_RELOJ_MS).toISOString() }).success).toBe(false);
  });
});
