import { describe, expect, it } from "vitest";
import { CABECERA_CATALOGO } from "@/lib/inventario-csv";
import { formularioDe, textoIva, validarEdicion } from "@/lib/inventario-editar";
import {
  csvDeSeleccion, resumenDesactivacion, resumenEliminacion, textoSeleccionados,
} from "@/lib/inventario-seleccion";

const base = {
  unit: "pieza", priceMinor: 12550, taxRateBps: 1600 as number | null, stock: 4,
  minimumStock: 2, active: true, updatedAt: "2026-03-01T10:00:00.000Z",
};
const items = [
  { ...base, id: "a", sku: "CAB-1", name: "Cable, grueso" },
  { ...base, id: "b", sku: "MAR-2", name: 'Martillo "pro"\nacero', taxRateBps: null, active: false },
  { ...base, id: "c", sku: "=SUMA", name: "Fórmula" },
];

describe("inventario — CSV de la selección", () => {
  it("lleva los encabezados del export del catálogo y solo lo seleccionado, en orden de lista", () => {
    const csv = csvDeSeleccion(items, new Set(["c", "a"]));
    const lineas = csv.replace(/^﻿/, "").split("\r\n");
    expect(lineas[0]).toBe(CABECERA_CATALOGO.join(","));
    expect(lineas[1]).toMatch(/^CAB-1,"Cable, grueso",pieza,125\.50,1600,4,2,si,/);
    expect(lineas[2]).toMatch(/^'=SUMA,/);
    expect(lineas).toHaveLength(4); // 2 filas + cabecera + salto final
  });

  it("escapa comillas y saltos de línea, y deja el IVA vacío si no hay", () => {
    const csv = csvDeSeleccion(items, new Set(["b"]));
    expect(csv).toContain('"Martillo ""pro""\nacero"');
    expect(csv).toMatch(/pieza,125\.50,,4,2,no,/);
  });

  it("sin selección no revienta", () => {
    expect(csvDeSeleccion(items, new Set())).toContain("\r\n");
  });
});

describe("inventario — resúmenes de lote", () => {
  it("eliminación: omite ceros y concuerda número", () => {
    expect(resumenEliminacion(["eliminado", "eliminado", "desactivado", "error"]))
      .toBe("2 eliminados, 1 desactivado, 1 con error.");
    expect(resumenEliminacion(["eliminado"])).toBe("1 eliminado.");
    expect(resumenEliminacion([])).toBe("Sin cambios.");
  });

  it("desactivación", () => {
    expect(resumenDesactivacion([true, true, false])).toBe("2 desactivados, 1 con error.");
    expect(resumenDesactivacion([true])).toBe("1 desactivado.");
    expect(resumenDesactivacion([false, false])).toBe("2 con error.");
  });

  it("texto de la barra", () => {
    expect(textoSeleccionados(1)).toBe("1 seleccionado");
    expect(textoSeleccionados(4)).toBe("4 seleccionados");
  });
});

describe("inventario — validar la edición", () => {
  it("convierte precio, IVA y mínimo a lo que espera el PATCH", () => {
    const r = validarEdicion({ price: "125.50", taxPercent: "16", minimumStock: "3" });
    expect(r).toEqual({ ok: true, datos: { priceMinor: 12550, taxRateBps: 1600, minimumStock: 3 } });
  });

  it("IVA vacío es sin IVA", () => {
    const r = validarEdicion({ price: "10", taxPercent: " ", minimumStock: "0" });
    expect(r.ok && r.datos.taxRateBps).toBeNull();
  });

  it("señala el campo con error", () => {
    expect(validarEdicion({ price: "abc", taxPercent: "", minimumStock: "1" })).toMatchObject({ ok: false, campo: "price" });
    expect(validarEdicion({ price: "1", taxPercent: "101", minimumStock: "1" })).toMatchObject({ ok: false, campo: "taxPercent" });
    expect(validarEdicion({ price: "1", taxPercent: "", minimumStock: "1.5" })).toMatchObject({ ok: false, campo: "minimumStock" });
    expect(validarEdicion({ price: "1", taxPercent: "", minimumStock: "-1" })).toMatchObject({ ok: false, campo: "minimumStock" });
    expect(validarEdicion({ price: "1", taxPercent: "", minimumStock: "" })).toMatchObject({ ok: false, campo: "minimumStock" });
  });

  it("el formulario parte de los valores actuales y el IVA se lee", () => {
    expect(formularioDe({ priceMinor: 12550, taxRateBps: 1600, minimumStock: 2 }))
      .toEqual({ price: "125.50", taxPercent: "16", minimumStock: "2" });
    expect(textoIva(1500)).toBe("15 %");
    expect(textoIva(null)).toBe("Sin IVA");
  });
});
