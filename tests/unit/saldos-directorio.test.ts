import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FranjaSaldo } from "@/components/orders/saldo-a-la-vista";
import { interpretarSaldosPorContacto, textoDeSaldo } from "@/lib/saldos-directorio";

const p = (saldoMinor: number, currency = "USD", id = "ord_a") => ({ id, currency, saldoMinor });

describe("134 — saldo a la vista", () => {
  it("suma por moneda y no mezcla monedas", () => {
    expect(textoDeSaldo([p(5000), p(2500)])).toContain("75.00");
    const mixto = textoDeSaldo([p(5000), p(2000, "PEN")]);
    expect(mixto).toContain(" + ");
    expect(mixto).toContain("50.00");
    expect(mixto).toContain("20.00");
    expect(mixto).not.toContain("70.00");
  });

  it("una respuesta inesperada es «no se pudo leer», no «nadie debe»", () => {
    expect(interpretarSaldosPorContacto({ contactos: {} })).toEqual({});
    expect(interpretarSaldosPorContacto({ contactos: { c: [p(1)] } })).toEqual({ c: [p(1)] });
    for (const malo of [null, {}, { contactos: [] }, { orders: [] }, { contactos: { c: {} } }, { contactos: { c: [{ id: "x" }] } }]) {
      expect(interpretarSaldosPorContacto(malo)).toBeNull();
    }
  });

  it("sin permiso la franja informa pero no ofrece abonar", () => {
    const pintar = (onAbonar?: () => void) => renderToStaticMarkup(createElement(FranjaSaldo, { pedidos: [p(7500)], onAbonar }));
    expect(pintar()).toContain("con saldo pendiente");
    expect(pintar()).not.toContain("Registrar abono");
    expect(pintar(() => {})).toContain("Registrar abono");
    expect(renderToStaticMarkup(createElement(FranjaSaldo, { pedidos: [] }))).toBe("");
  });
});
