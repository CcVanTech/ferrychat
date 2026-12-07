import { describe, expect, it } from "vitest";
import {
  CLAVE_COLUMNAS_INVENTARIO, COLUMNAS_INVENTARIO_POR_DEFECTO, alternarColumna,
  guardarColumnasEn, leerColumnasEn, normalizarColumnas,
} from "@/lib/inventario-columnas";

function almacenCon(valor: string | null) {
  const datos = new Map<string, string>();
  if (valor !== null) datos.set(CLAVE_COLUMNAS_INVENTARIO, valor);
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => { datos.set(k, v); },
  };
}

describe("inventario — columnas visibles", () => {
  it("sin valor guardado: las de por defecto, sin IVA", () => {
    const v = leerColumnasEn(almacenCon(null));
    expect(v).toEqual([...COLUMNAS_INVENTARIO_POR_DEFECTO]);
    expect(v).not.toContain("iva");
  });

  it("un valor roto, vacío o de otra forma cae al valor por defecto", () => {
    for (const crudo of ["{no json", "[]", "{}", "42", '["nada","otra"]', "null"]) {
      expect(leerColumnasEn(almacenCon(crudo))).toEqual([...COLUMNAS_INVENTARIO_POR_DEFECTO]);
    }
  });

  it("un almacén que lanza no rompe la lectura ni la escritura", () => {
    const roto = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(leerColumnasEn(roto)).toEqual([...COLUMNAS_INVENTARIO_POR_DEFECTO]);
    expect(() => guardarColumnasEn(roto, ["sku"])).not.toThrow();
  });

  it("normaliza: descarta desconocidas y repetidas y respeta el orden de la tabla", () => {
    expect(normalizarColumnas(["precio", "sku", "x", "sku", 3, "iva"])).toEqual(["sku", "precio", "iva"]);
  });

  it("guarda y vuelve a leer lo mismo", () => {
    const a = almacenCon(null);
    guardarColumnasEn(a, ["producto", "iva"]);
    expect(leerColumnasEn(a)).toEqual(["producto", "iva"]);
  });

  it("alternar agrega en su lugar y quita; la última visible no se quita", () => {
    expect(alternarColumna(["sku", "precio"], "iva")).toEqual(["sku", "precio", "iva"]);
    expect(alternarColumna(["sku", "precio"], "sku")).toEqual(["precio"]);
    expect(alternarColumna(["precio"], "precio")).toEqual(["precio"]);
  });
});
