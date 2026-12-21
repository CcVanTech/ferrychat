import { describe, expect, it } from "vitest";
import {
  cobroPorRevisar, ETIQUETA_COBRO_POR_REVISAR, seguimientoCobroElegible, seguimientoCobroSchema,
} from "@/lib/seguimiento-cobro";

describe("095 — fecha de seguimiento de cobro (schema)", () => {
  it("acepta fechas civiles pasadas, de hoy y futuras, y null para quitarla", () => {
    for (const paymentFollowUpDate of ["2020-01-01", "2026-12-21", "2027-03-15", null]) {
      expect(seguimientoCobroSchema.safeParse({ paymentFollowUpDate }).success, String(paymentFollowUpDate)).toBe(true);
    }
  });

  it("rechaza fechas que no existen, formatos raros y llaves extra o faltantes", () => {
    for (const malo of [
      { paymentFollowUpDate: "2026-02-30" },
      { paymentFollowUpDate: "2026-13-01" },
      { paymentFollowUpDate: "2026-2-1" },
      { paymentFollowUpDate: "21/12/2026" },
      { paymentFollowUpDate: " 2026-12-21 " },
      { paymentFollowUpDate: "" },
      { paymentFollowUpDate: 20261221 },
      {},
      { paymentFollowUpDate: null, extra: true },
    ]) {
      expect(seguimientoCobroSchema.safeParse(malo).success, JSON.stringify(malo)).toBe(false);
    }
  });
});

describe("095 — elegibilidad de la fecha de seguimiento", () => {
  it("solo Confirmado, Preparando o Entregado con saldo positivo", () => {
    for (const estado of ["confirmado", "preparando", "entregado"]) {
      expect(seguimientoCobroElegible(estado, { saldoMinor: 1 }), estado).toBe(true);
      expect(seguimientoCobroElegible(estado, { saldoMinor: 1000 }), estado).toBe(true);
      expect(seguimientoCobroElegible(estado, { saldoMinor: 0 }), estado).toBe(false);
    }
    for (const estado of ["borrador", "cancelado", "otro"]) {
      expect(seguimientoCobroElegible(estado, { saldoMinor: 1000 }), estado).toBe(false);
    }
    expect(seguimientoCobroElegible("confirmado", { saldoMinor: -1 })).toBe(false);
    expect(seguimientoCobroElegible("confirmado", { saldoMinor: Number.NaN })).toBe(false);
  });
});

describe("095 — «Cobro por revisar»", () => {
  const base = { status: "confirmado", cobro: { saldoMinor: 500 } };

  it("marca desde la fecha inclusive (pasada y hoy) y no antes", () => {
    expect(cobroPorRevisar({ ...base, paymentFollowUpDate: "2026-12-20" }, "2026-12-21")).toBe(true);
    expect(cobroPorRevisar({ ...base, paymentFollowUpDate: "2026-12-21" }, "2026-12-21")).toBe(true);
    expect(cobroPorRevisar({ ...base, paymentFollowUpDate: "2026-12-22" }, "2026-12-21")).toBe(false);
    expect(cobroPorRevisar({ ...base, paymentFollowUpDate: null }, "2026-12-21")).toBe(false);
    expect(cobroPorRevisar({ ...base }, "2026-12-21")).toBe(false);
  });

  it("no marca pedidos inelegibles aunque la fecha guardada ya haya llegado", () => {
    const fecha = "2026-12-20";
    expect(cobroPorRevisar({ status: "confirmado", cobro: { saldoMinor: 0 }, paymentFollowUpDate: fecha }, "2026-12-21")).toBe(false);
    expect(cobroPorRevisar({ status: "cancelado", cobro: { saldoMinor: 500 }, paymentFollowUpDate: fecha }, "2026-12-21")).toBe(false);
    expect(cobroPorRevisar({ status: "borrador", cobro: { saldoMinor: 500 }, paymentFollowUpDate: fecha }, "2026-12-21")).toBe(false);
    expect(cobroPorRevisar({ status: "preparando", cobro: { saldoMinor: 1 }, paymentFollowUpDate: fecha }, "2026-12-21")).toBe(true);
    expect(cobroPorRevisar({ status: "entregado", cobro: { saldoMinor: 1 }, paymentFollowUpDate: fecha }, "2026-12-21")).toBe(true);
  });

  it("ignora fechas u hoy inválidos y usa la etiqueta exacta", () => {
    expect(cobroPorRevisar({ ...base, paymentFollowUpDate: "2026-02-30" }, "2026-12-21")).toBe(false);
    expect(cobroPorRevisar({ ...base, paymentFollowUpDate: "2026-12-20" }, "no-es-fecha")).toBe(false);
    expect(ETIQUETA_COBRO_POR_REVISAR).toBe("Cobro por revisar");
  });
});
