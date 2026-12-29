import { describe, expect, it } from "vitest";
import {
  alPulsarMaestra, estadoMaestra, textoSeleccionados, textoSeleccionarTodos,
} from "@/lib/seleccion-listado";

describe("seleccion-listado", () => {
  it("el recuento usa singular solo con 1", () => {
    expect(textoSeleccionados(0)).toBe("0 seleccionados");
    expect(textoSeleccionados(1)).toBe("1 seleccionado");
    expect(textoSeleccionados(2)).toBe("2 seleccionados");
  });

  it("la maestra es ninguna, parcial o todas según lo visible", () => {
    expect(estadoMaestra(0, 5)).toBe("ninguna");
    expect(estadoMaestra(2, 5)).toBe("parcial");
    expect(estadoMaestra(5, 5)).toBe("todas");
    expect(estadoMaestra(0, 0)).toBe("ninguna");
    expect(estadoMaestra(1, 1)).toBe("todas");
  });

  it("pulsar la maestra: parcial o vacía selecciona todos; marcada quita", () => {
    expect(alPulsarMaestra("ninguna")).toBe("seleccionar-todos");
    expect(alPulsarMaestra("parcial")).toBe("seleccionar-todos");
    expect(alPulsarMaestra("todas")).toBe("quitar");
  });

  it("«Seleccionar todos» dice cuántos cuando hay filtros", () => {
    expect(textoSeleccionarTodos(12, false)).toBe("Seleccionar todos");
    expect(textoSeleccionarTodos(7, true)).toBe("Seleccionar los 7");
  });
});
