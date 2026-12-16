import { describe, expect, it } from "vitest";
import { componerDireccion } from "@/lib/direccion";
import { alertaDeSaldo, saldoDeContacto, type SaldoPendiente } from "@/lib/saldos";

const saldo = (contactId: string, saldoMinor: number, currency = "USD"): SaldoPendiente => ({
  orderId: `o-${contactId}-${saldoMinor}`, contactId, contactName: "x", conversationId: null,
  saldoMinor, totalMinor: saldoMinor, currency,
});

describe("alerta de saldo", () => {
  it("avisa solo de confirmados, en preparación y entregados con deuda", () => {
    for (const e of ["confirmado", "preparando", "entregado"]) expect(alertaDeSaldo(e, 1)).toBe(true);
    expect(alertaDeSaldo("borrador", 100)).toBe(false);
    expect(alertaDeSaldo("cancelado", 100)).toBe(false);
    expect(alertaDeSaldo("entregado", 0)).toBe(false);
  });

  it("suma por contacto, un total por moneda", () => {
    const lista = [saldo("a", 3659), saldo("a", 2000), saldo("a", 500, "MXN"), saldo("b", 10)];
    expect(saldoDeContacto(lista, "a")?.totales).toEqual([
      { currency: "USD", saldoMinor: 5659 },
      { currency: "MXN", saldoMinor: 500 },
    ]);
    expect(saldoDeContacto(lista, "c")).toBeNull();
  });
});

describe("componerDireccion", () => {
  it("une las partes y pone la referencia al final", () => {
    expect(componerDireccion({
      label: "Obra", street: "Av. A", crossStreet: "Calle B", houseNumber: "N34-12",
      sector: "La Primavera", city: "Quito", reference: "portón verde",
    })).toBe("Av. A y Calle B, N34-12, La Primavera, Quito. Ref.: portón verde");
  });

  it("omite lo vacío", () => {
    expect(componerDireccion({ label: "Casa", street: " Av. A ", city: "Quito", sector: "  " }))
      .toBe("Av. A, Quito");
  });
});
