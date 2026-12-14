import { describe, expect, it } from "vitest";
import { claveDeCiclo, puedeTransicionar, TRANSICIONES, type EstadoPedido } from "@/lib/pedidos-transiciones";

const ESTADOS = Object.keys(TRANSICIONES) as EstadoPedido[];

describe("transiciones de pedido", () => {
  it("permite el camino normal y cancelar mientras no se entregue", () => {
    expect(puedeTransicionar("borrador", "confirmado")).toBe(true);
    expect(puedeTransicionar("confirmado", "preparando")).toBe(true);
    expect(puedeTransicionar("preparando", "entregado")).toBe(true);
    for (const e of ["borrador", "confirmado", "preparando"] as const) {
      expect(puedeTransicionar(e, "cancelado")).toBe(true);
    }
  });

  it("a borrador solo se vuelve desde confirmado (reversión) o cancelado (reapertura)", () => {
    expect(puedeTransicionar("confirmado", "borrador")).toBe(true);
    expect(puedeTransicionar("cancelado", "borrador")).toBe(true);
    for (const e of ["borrador", "preparando", "entregado"] as const) {
      expect(puedeTransicionar(e, "borrador")).toBe(false);
    }
  });

  it("un entregado no sale de su estado: ni cancelar ni reabrir", () => {
    for (const a of ESTADOS) expect(puedeTransicionar("entregado", a)).toBe(false);
  });

  it("un cancelado solo puede volver a borrador", () => {
    expect(TRANSICIONES.cancelado).toEqual(["borrador"]);
  });

  it("la llave de ciclo conserva la forma original en el primero y separa los siguientes", () => {
    expect(claveDeCiclo("order:o:confirm:i", 0)).toBe("order:o:confirm:i");
    expect(claveDeCiclo("order:o:confirm:i", 1)).toBe("order:o:confirm:i:c1");
    expect(claveDeCiclo("order:o:confirm:i", 2)).not.toBe(claveDeCiclo("order:o:confirm:i", 1));
  });
});
