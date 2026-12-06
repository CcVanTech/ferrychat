import { describe, expect, it } from "vitest";
import { ETIQUETA_ESTADO_DE_STOCK, estadoDeStock } from "@/lib/inventario";

describe("080 — estado de stock de un artículo", () => {
  it("por encima del mínimo está normal", () => {
    expect(estadoDeStock({ stock: 3, minimumStock: 2 })).toBe("normal");
    expect(ETIQUETA_ESTADO_DE_STOCK.normal).toBeNull();
  });

  it("igual o por debajo del mínimo avisa de stock bajo", () => {
    expect(estadoDeStock({ stock: 2, minimumStock: 2 })).toBe("bajo");
    expect(estadoDeStock({ stock: 1, minimumStock: 2 })).toBe("bajo");
    expect(ETIQUETA_ESTADO_DE_STOCK.bajo).toBe("Stock bajo");
  });

  it("sin existencia está agotado, aunque el mínimo sea cero", () => {
    expect(estadoDeStock({ stock: 0, minimumStock: 0 })).toBe("agotado");
    expect(estadoDeStock({ stock: 0, minimumStock: 5 })).toBe("agotado");
    expect(ETIQUETA_ESTADO_DE_STOCK.agotado).toBe("Agotado");
  });
});
