import { describe, expect, it } from "vitest";
import { vistaDeArticulos } from "@/lib/pedidos-ui";

describe("vistaDeArticulos", () => {
  it("el borrador usa tarjetas editables", () => {
    expect(vistaDeArticulos("borrador")).toBe("tarjetas");
  });
  it.each(["confirmado", "preparando", "entregado", "cancelado"] as const)("%s usa tabla de solo lectura", (e) => {
    expect(vistaDeArticulos(e)).toBe("tabla");
  });
});
