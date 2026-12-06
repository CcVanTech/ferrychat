import { describe, expect, it } from "vitest";
import { cortarPagina, FILAS_POR_PAGINA } from "@/lib/paginacion-local";

/** 080 — Paginación en el cliente de Pedidos e Inventario (20 por página). */

const filas = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("cortarPagina", () => {
  it("corta de 20 en 20 y conserva el total", () => {
    expect(FILAS_POR_PAGINA).toBe(20);
    const primera = cortarPagina(filas(45), 1);
    expect(primera.items).toHaveLength(20);
    expect(primera.items[0]).toBe(1);
    expect(primera).toMatchObject({ pagina: 1, paginas: 3, total: 45 });

    const segunda = cortarPagina(filas(45), 2);
    expect(segunda.items[0]).toBe(21);
    expect(segunda.items.at(-1)).toBe(40);

    const tercera = cortarPagina(filas(45), 3);
    expect(tercera.items).toEqual([41, 42, 43, 44, 45]);
  });

  it("una página fuera de rango cae a la última válida", () => {
    expect(cortarPagina(filas(45), 99)).toMatchObject({ pagina: 3, paginas: 3 });
    expect(cortarPagina(filas(45), 99).items[0]).toBe(41);
  });

  it("una página ilegible cae a la primera", () => {
    for (const p of [0, -2, Number.NaN]) {
      expect(cortarPagina(filas(45), p)).toMatchObject({ pagina: 1, paginas: 3 });
    }
  });

  it("una lista vacía es «página 1 de 1» sin filas", () => {
    expect(cortarPagina([], 3)).toEqual({ items: [], pagina: 1, paginas: 1, total: 0 });
  });

  it("respeta un tamaño de página distinto", () => {
    expect(cortarPagina(filas(10), 2, 4).items).toEqual([5, 6, 7, 8]);
    expect(cortarPagina(filas(10), 3, 4)).toMatchObject({ pagina: 3, paginas: 3 });
  });
});
