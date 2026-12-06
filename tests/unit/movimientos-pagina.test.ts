import { describe, expect, it } from "vitest";
import { numerosDePagina, paginaEfectiva, totalDePaginas } from "@/lib/movimientos-pagina";

/** 080 — Paginación numerada de los movimientos de inventario. */
describe("080 — total de páginas", () => {
  it.each([
    [0, 1], [1, 1], [20, 1], [21, 2], [40, 2], [41, 3], [47, 3],
  ])("%i movimientos → %i páginas (tamaño 20)", (total, esperado) => {
    expect(totalDePaginas(total, 20)).toBe(esperado);
  });

  it("una lista vacía tiene una sola página (nunca «página 0»)", () => {
    expect(totalDePaginas(0, 20)).toBe(1);
    expect(totalDePaginas(Number.NaN, 20)).toBe(1);
  });
});

describe("080 — página efectiva", () => {
  it("respeta una página dentro de rango", () => {
    expect(paginaEfectiva(2, 47, 20)).toBe(2);
  });
  it("una página fuera de rango cae a la última válida", () => {
    expect(paginaEfectiva(99, 47, 20)).toBe(3);
    expect(paginaEfectiva(2, 0, 20)).toBe(1);
  });
  it("una página ilegible o menor que 1 cae a la primera", () => {
    for (const p of [0, -3, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(paginaEfectiva(p, 47, 20)).toBe(1);
    }
  });
  it("trunca un decimal", () => {
    expect(paginaEfectiva(2.9, 47, 20)).toBe(2);
  });
});

describe("080 — números de página", () => {
  it("con una página muestra solo la 1", () => {
    expect(numerosDePagina(1, 1)).toEqual([1]);
    expect(numerosDePagina(1, 0)).toEqual([1]);
  });
  it("pocas páginas: todas, sin elipsis", () => {
    expect(numerosDePagina(2, 3)).toEqual([1, 2, 3]);
    expect(numerosDePagina(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it("muchas páginas: primera, última, vecinas y elipsis donde se salta", () => {
    expect(numerosDePagina(1, 20)).toEqual([1, 2, "…", 20]);
    expect(numerosDePagina(10, 20)).toEqual([1, "…", 9, 10, 11, "…", 20]);
    expect(numerosDePagina(20, 20)).toEqual([1, "…", 19, 20]);
  });
  it("un hueco de una sola página muestra el número, no la elipsis", () => {
    expect(numerosDePagina(4, 20)).toEqual([1, 2, 3, 4, 5, "…", 20]);
    expect(numerosDePagina(17, 20)).toEqual([1, "…", 16, 17, 18, 19, 20]);
  });
  it("nunca repite números y la actual siempre aparece", () => {
    for (let paginas = 1; paginas <= 30; paginas++) {
      for (let actual = 1; actual <= paginas; actual++) {
        const r = numerosDePagina(actual, paginas);
        const nums = r.filter((x): x is number => x !== "…");
        expect(new Set(nums).size).toBe(nums.length);
        expect(nums).toContain(actual);
        expect(nums[0]).toBe(1);
        expect(nums[nums.length - 1]).toBe(paginas);
        expect([...nums].sort((a, b) => a - b)).toEqual(nums);
      }
    }
  });
});
