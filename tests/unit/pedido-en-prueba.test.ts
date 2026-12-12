import { describe, expect, it } from "vitest";
import { PedidoEnPruebaError, respuestaDeErrorDePedido } from "@/server/orders/errores";

describe("pedido sobre conversación de prueba", () => {
  it("se traduce a 409 sandbox_violation", () => {
    expect(respuestaDeErrorDePedido(new PedidoEnPruebaError())).toMatchObject({ status: 409, code: "sandbox_violation" });
  });
  it("otros errores no se tragan", () => {
    expect(respuestaDeErrorDePedido(new Error("x"))).toBeNull();
    expect(respuestaDeErrorDePedido(null)).toBeNull();
  });
});
