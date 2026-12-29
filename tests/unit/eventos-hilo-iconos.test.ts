import { describe, expect, it } from "vitest";
import { iconoDePedido } from "@/lib/eventos-hilo";

describe("135 — ícono de un evento de pedido", () => {
  it("se decide por la clase del cambio, no por el texto", () => {
    expect(iconoDePedido("abono_registrado")).toBe("abono");
    for (const c of ["abono_anulado", "devolucion_registrada", "devolucion_anulada"]) expect(iconoDePedido(c)).toBe("reverso");
    for (const c of ["direccion", "fecha", "tipo"]) expect(iconoDePedido(c)).toBe("entrega");
  });

  it("estados, renglones y clases desconocidas usan el del pedido", () => {
    for (const c of [undefined, null, "", "lineas", "nota", "responsable_cobro", "modalidad", "otra", "toString"]) {
      expect(iconoDePedido(c)).toBe("pedido");
    }
  });
});
