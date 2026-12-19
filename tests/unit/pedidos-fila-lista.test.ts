import { describe, expect, it } from "vitest";
import {
  abreviarCantidad, cambioSinGuardar, cantidadExacta, enTope, etiquetaLapiz, textoCantidadFila, textoMaximo, unidadConPlural,
} from "@/lib/pedidos-fila-lista";

describe("fila de la vista Lista: textos", () => {
  it("plural con «s» salvo cuando es exactamente 1", () => {
    expect(unidadConPlural(1, "saco")).toBe("saco");
    expect(unidadConPlural(0, "saco")).toBe("sacos");
    expect(unidadConPlural(10, "saco")).toBe("sacos");
  });

  it("abrevia desde 10 000 con un decimal como mucho", () => {
    expect(abreviarCantidad(9999)).toBe("9999");
    expect(abreviarCantidad(10_000)).toBe("10 mil");
    expect(abreviarCantidad(12_500)).toBe("12.5 mil");
    expect(abreviarCantidad(999_949)).toBe("999.9 mil");
    expect(abreviarCantidad(1_000_000)).toBe("1 M");
    expect(abreviarCantidad(1_250_000)).toBe("1.3 M");
  });

  it("cantidad exacta con separador de miles", () => {
    expect(cantidadExacta(10)).toBe("10");
    expect(cantidadExacta(10_000)).toBe("10,000");
    expect(cantidadExacta(1_234_567)).toBe("1,234,567");
  });

  it("texto de la fila: corto sin «×» y exacto para el title", () => {
    expect(textoCantidadFila(1, "saco")).toEqual({ corto: "1 saco", exacto: "1 saco" });
    expect(textoCantidadFila(10, "saco")).toEqual({ corto: "10 sacos", exacto: "10 sacos" });
    expect(textoCantidadFila(10_000, "saco")).toEqual({ corto: "10 mil sacos", exacto: "10,000 sacos" });
    expect(textoCantidadFila(1_200_000, "saco").corto).toBe("1.2 M sacos");
    expect(textoCantidadFila(10, "saco").corto).not.toMatch(/×/);
  });

  it("nombre accesible del lápiz y texto de «Máx.»", () => {
    expect(etiquetaLapiz("Cemento", 10, "saco")).toBe("Cambiar cantidad de Cemento: 10 sacos");
    expect(etiquetaLapiz("Cemento", 1, "saco")).toBe("Cambiar cantidad de Cemento: 1 saco");
    expect(textoMaximo(12)).toBe("Máx. 12");
  });

  it("tope: solo con tope conocido y cantidad ≥ tope", () => {
    expect(enTope(9, 10)).toBe(false);
    expect(enTope(10, 10)).toBe(true);
    expect(enTope(5, undefined)).toBe(false);
  });

  it("cambio sin guardar solo con dato fiable de lo guardado", () => {
    expect(cambioSinGuardar(3, undefined)).toBe(false);
    expect(cambioSinGuardar(3, 3)).toBe(false);
    expect(cambioSinGuardar(3, 2)).toBe(true);
    expect(cambioSinGuardar(1, 0)).toBe(true); // artículo nuevo, aún no guardado
  });
});
