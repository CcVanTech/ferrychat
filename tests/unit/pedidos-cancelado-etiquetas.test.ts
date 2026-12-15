import { describe, expect, it } from "vitest";
import { totalDeLinea, totalesDePedido } from "@/lib/pedidos";
import { etiquetaAccion } from "@/lib/pedidos-ui";

describe("etiquetaAccion", () => {
  it("usa el gerundio mientras la petición está en vuelo", () => {
    expect(etiquetaAccion("confirmar", true)).toBe("Confirmando…");
    expect(etiquetaAccion("preparando", true)).toBe("Preparando…");
    expect(etiquetaAccion("entregado", true)).toBe("Entregando…");
    expect(etiquetaAccion("reabrir", true)).toBe("Reabriendo…");
  });
  it("sin petición en vuelo muestra la acción", () => {
    expect(etiquetaAccion("confirmar", false)).toBe("Confirmar pedido");
    expect(etiquetaAccion("volver_borrador", false)).toBe("Volver a borrador");
    expect(etiquetaAccion("volver_borrador", true)).toBe("Volviendo a borrador…");
    expect(etiquetaAccion("reabrir", false)).toBe("Reabrir como borrador");
  });
});

describe("borrador cancelado sin confirmar", () => {
  // cancelOrder deja los renglones tal cual los guardó el borrador: subtotal 0.
  const lineas = [{ quantity: 1, unitPriceMinor: 9000, taxRateBps: null, lineSubtotalMinor: 0, lineTaxMinor: 0 }];
  it("estima el renglón con precio × cantidad", () => {
    expect(totalDeLinea(lineas[0]!, "cancelado")).toBe(9000);
  });
  it("estima el total aunque el snapshot del pedido sea 0", () => {
    const t = totalesDePedido({
      estado: "cancelado", lineas, snapshot: { subtotalMinor: 0, taxMinor: 0, totalMinor: 0 },
    });
    expect(t.totalMinor).toBe(9000);
    expect(t.estimado).toBe(true);
  });
  it("un cancelado que sí se confirmó conserva su snapshot", () => {
    const congeladas = [{ quantity: 2, unitPriceMinor: 9000, taxRateBps: null, lineSubtotalMinor: 18000, lineTaxMinor: 0 }];
    const t = totalesDePedido({
      estado: "cancelado", lineas: congeladas, snapshot: { subtotalMinor: 18000, taxMinor: 0, totalMinor: 18000 },
    });
    expect(t.totalMinor).toBe(18000);
    expect(t.estimado).toBe(false);
  });
});
