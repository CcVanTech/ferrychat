import { describe, expect, it } from "vitest";
import { leerTarifa, seleccionDeIva, tarifaDeSeleccion, textoIva } from "@/lib/inventario-iva";
import { cuerpoDeCambios, estadoInicial } from "@/lib/inventario-edicion";
import { interpretarFila, planificarImportacion } from "@/lib/inventario-csv";

describe("128 · IVA del artículo", () => {
  it.each([null, 0, 500, 800, 1500, 1250, 1, 9999, 10_000])("reabre %s sin pérdida", (bps) => {
    expect(tarifaDeSeleccion(seleccionDeIva(bps))).toEqual({ ok: true, bps });
  });

  it("sin definir y 0 % explícito no se confunden", () => {
    expect(seleccionDeIva(null).iva).toBe("");
    expect(seleccionDeIva(0).iva).toBe("0");
    expect(textoIva(null)).toBe("Sin definir");
    expect(textoIva(0)).toBe("0 %");
  });

  it("la tarifa personalizada admite coma o punto, hasta 2 decimales, de 0 a 100", () => {
    expect([leerTarifa("12,5"), leerTarifa(" 12.55 "), leerTarifa("0"), leerTarifa("100")]).toEqual([1250, 1255, 0, 10_000]);
    for (const mala of ["", "100.01", "101", "-1", "12.555", "1e2", "12%", "abc", "1,234.5"]) expect(leerTarifa(mala), mala).toBeNull();
    expect(tarifaDeSeleccion({ iva: "otro", taxPercent: "" })).toEqual({ ok: false });
  });

  it("fuera de «Personalizado» el texto escondido no cuenta", () => {
    expect(tarifaDeSeleccion({ iva: "", taxPercent: "abc" })).toEqual({ ok: true, bps: null });
  });

  it("editar otro dato no cambia un IVA sin definir ni un 0 %", () => {
    for (const taxRateBps of [null, 0]) {
      const inicial = estadoInicial({ name: "A", sku: "A-1", priceMinor: 100, taxRateBps, minimumStock: 0 });
      const cambio = cuerpoDeCambios(inicial, { ...inicial, form: { ...inicial.form, price: "2" } }, false);
      expect(cambio).toMatchObject({ ok: true, cuerpo: { priceMinor: 200, taxRateBps } });
    }
    const inicial = estadoInicial({ name: "A", sku: "A-1", priceMinor: 100, taxRateBps: null, minimumStock: 0 });
    expect(cuerpoDeCambios(inicial, { ...inicial, form: { ...inicial.form, iva: "0" } }, false))
      .toMatchObject({ ok: true, cuerpo: { taxRateBps: 0 } });
  });

  it("CSV: el 0 se conserva y la celda vacía es sin definir al crear y no toca al actualizar", () => {
    const fila = (tax: string) => ({ linea: 2, valores: { sku: "A-1", name: "A", price: "1", tax } });
    expect(interpretarFila(fila("0"))).toMatchObject({ campos: { taxRateBps: 0 } });
    expect(planificarImportacion([fila("")], new Map(), { actualizarExistentes: true }).filas[0]!.datos!.taxRateBps).toBeNull();
    const actual = { id: "i", sku: "A-1", name: "A", unit: "pieza", priceMinor: 100, taxRateBps: 1500, stock: 0, minimumStock: 0, active: true };
    expect(planificarImportacion([fila("")], new Map([["a-1", actual]]), { actualizarExistentes: true }).filas[0]!.accion).toBe("omitir");
  });
});
