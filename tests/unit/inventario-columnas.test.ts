import { describe, expect, it } from "vitest";
import {
  CLAVE_COLUMNAS_INVENTARIO, COLUMNAS_INVENTARIO_POR_DEFECTO, alternarColumna,
  COLUMNAS_INVENTARIO, guardarColumnasEn, leerColumnasEn, normalizarColumnas,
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

  it("la vista previa es la primera columna y viene visible por defecto", () => {
    expect(COLUMNAS_INVENTARIO[0].id).toBe("vista");
    expect(COLUMNAS_INVENTARIO[0].titulo).toBe("Vista previa");
    expect(COLUMNAS_INVENTARIO_POR_DEFECTO[0]).toBe("vista");
  });

  it("una preferencia anterior (lista sin versión) que no conoce la vista previa la muestra", () => {
    const v = leerColumnasEn(almacenCon(JSON.stringify(["sku", "producto", "precio"])));
    expect(v).toEqual(["vista", "sku", "producto", "categoria", "promo", "precio"]);
  });

  it("una preferencia anterior con la tabla por defecto vieja gana la vista previa y conserva el resto", () => {
    const vieja = ["sku", "producto", "existencia", "minimo", "estado", "precio", "actualizado"];
    expect(leerColumnasEn(almacenCon(JSON.stringify(vieja)))).toEqual(["vista", "sku", "producto", "categoria", "promo", "existencia", "minimo", "estado", "precio", "actualizado"]);
  });

  it("la vista previa que se oculta a propósito se queda oculta al guardar y releer", () => {
    const a = almacenCon(null);
    guardarColumnasEn(a, ["sku", "precio"]);
    expect(leerColumnasEn(a)).toEqual(["sku", "precio"]);
    expect(JSON.parse(a.datos.get(CLAVE_COLUMNAS_INVENTARIO)!)).toEqual({ v: 4, columnas: ["sku", "precio"] });
  });

  it("el formato nuevo con valores inválidos cae al por defecto", () => {
    for (const crudo of ['{"v":4,"columnas":[]}', '{"v":4}', '{"v":5,"columnas":["sku"]}', '{"v":2,"columnas":[]}']) {
      expect(leerColumnasEn(almacenCon(crudo))).toEqual([...COLUMNAS_INVENTARIO_POR_DEFECTO]);
    }
  });

  it("alternar la vista previa la deja en su lugar canónico", () => {
    expect(alternarColumna(["sku", "precio"], "vista")).toEqual(["vista", "sku", "precio"]);
  });

  it("081 — «Categoría» va tras Producto y viene visible por defecto", () => {
    const ids = COLUMNAS_INVENTARIO.map((c) => c.id);
    expect(ids.indexOf("categoria")).toBe(ids.indexOf("producto") + 1);
    expect(COLUMNAS_INVENTARIO_POR_DEFECTO).toContain("categoria");
  });

  it("081 — una preferencia de la versión 2 no se rompe y gana «Categoría»", () => {
    const v2 = { v: 2, columnas: ["vista", "sku", "precio"] };
    expect(leerColumnasEn(almacenCon(JSON.stringify(v2)))).toEqual(["vista", "sku", "categoria", "promo", "precio"]);
  });

  it("094 — «Promo» va tras Categoría, viene visible por defecto y una versión 3 gana la columna", () => {
    const ids = COLUMNAS_INVENTARIO.map((c) => c.id);
    expect(ids.indexOf("promo")).toBe(ids.indexOf("categoria") + 1);
    expect(COLUMNAS_INVENTARIO_POR_DEFECTO).toContain("promo");
    const v3 = { v: 3, columnas: ["vista", "sku", "precio"] };
    expect(leerColumnasEn(almacenCon(JSON.stringify(v3)))).toEqual(["vista", "sku", "promo", "precio"]);
  });

  it("081 — «Categoría» oculta a propósito (versión 3) se queda oculta", () => {
    const a = almacenCon(null);
    guardarColumnasEn(a, ["vista", "sku", "precio"]);
    expect(leerColumnasEn(a)).toEqual(["vista", "sku", "precio"]);
  });
});
