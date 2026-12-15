import { describe, expect, it } from "vitest";
import { conteosHistorial, filtrarHistorial, FILTROS_HISTORIAL } from "@/lib/pedidos-ui";

const lista = [
  { id: "a", status: "entregado" },
  { id: "b", status: "cancelado" },
  { id: "c", status: "entregado" },
];

describe("filtro del historial de pedidos", () => {
  it("«todos» conserva todo en el mismo orden", () => {
    expect(filtrarHistorial(lista, "todos").map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
  it("filtra por entregado o cancelado", () => {
    expect(filtrarHistorial(lista, "entregado").map((x) => x.id)).toEqual(["a", "c"]);
    expect(filtrarHistorial(lista, "cancelado").map((x) => x.id)).toEqual(["b"]);
  });
  it("cuenta cada chip", () => {
    expect(conteosHistorial(lista)).toEqual({ todos: 3, entregado: 2, cancelado: 1 });
    expect(conteosHistorial([])).toEqual({ todos: 0, entregado: 0, cancelado: 0 });
  });
  it("con un solo pedido los chips siguen coherentes", () => {
    const uno = [{ id: "x", status: "cancelado" }];
    expect(conteosHistorial(uno).entregado).toBe(0);
    expect(filtrarHistorial(uno, "entregado")).toEqual([]);
  });
  it("ofrece los tres chips en orden", () => {
    expect(FILTROS_HISTORIAL.map((o) => o.valor)).toEqual(["todos", "entregado", "cancelado"]);
  });
});
