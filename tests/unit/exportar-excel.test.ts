import { describe, expect, it } from "vitest";
import {
  catalogoACsv, claveSku, leerCsvInventario, movimientosACsv, planificarImportacion,
  type ArticuloActual,
} from "@/lib/inventario-csv";

/** «Exportar» abre en columnas en Excel en español y vuelve a importarse sin cambios. */
const base = {
  unit: "pieza", priceMinor: 125_050, taxRateBps: 1500, stock: 3, minimumStock: 1, active: true,
};
const articulos: ArticuloActual[] = [
  { id: "1", sku: "A-1", name: 'Tubo 1,5"; corto', ...base },
  { id: "2", sku: "-20X", name: "=no es fórmula", ...base, taxRateBps: null, priceMinor: 5, active: false },
  { id: "3", sku: "@b", name: "+ barato", ...base, unit: "-m" },
];
const csv = () => catalogoACsv(articulos.map((a) => ({ ...a, updatedAt: "2026-12-28T00:00:00Z" })));

function plan(texto: string) {
  const leido = leerCsvInventario(texto);
  if (!leido.ok) throw new Error(leido.error);
  const existentes = new Map(articulos.map((a) => [claveSku(a.sku), a]));
  return planificarImportacion(leido.filas, existentes, { actualizarExistentes: true });
}

describe("exportar para Excel en español", () => {
  it("usa «;», BOM, CRLF y coma decimal, con las mismas columnas", () => {
    const lineas = csv().split("\r\n");
    expect(lineas[0]).toBe("\uFEFFsku;nombre;unidad;precio;iva_puntos_base;existencia;minimo;activo;actualizado");
    expect(lineas[1]).toContain(";pieza;1250,50;1500;3;1;si;");
    expect(lineas.at(-1)).toBe("");
  });

  it("conserva la protección contra fórmulas", () => {
    expect(csv()).toContain("\r\n'-20X;'=no es fórmula;pieza;0,05;;");
    const movimientos = movimientosACsv([{
      createdAt: "2026-01-02T00:00:00Z", itemName: "@x", itemSku: "S", kind: "ajuste",
      quantityDelta: -4, stockAfter: 1, reason: "Merma; rota", actor: null,
    }]);
    expect(movimientos).toBe(
      '\uFEFFfecha;articulo;sku;tipo;delta;saldo;motivo;usuario\r\n2026-01-02T00:00:00.000Z;\'@x;S;ajuste;-4;1;"Merma; rota";\r\n'
    );
  });

  it("exportar e importar no cambia nada, ni con textos que parecen fórmulas", () => {
    const p = plan(csv());
    expect(p.filas.map((f) => [f.sku, f.accion, f.cambios])).toEqual(articulos.map((a) => [a.sku, "omitir", []]));
  });

  it.each(["=x", "-10", "+593", "@a"])("ida y vuelta exacta de «%s» con 0, 1 y 2 comillas, también en el SKU", (texto) => {
    const originales = ["", "'", "''"].map((comillas, n): ArticuloActual => ({
      ...base, id: String(n), sku: comillas + texto, name: comillas + texto, unit: comillas + texto,
    }));
    const leido = leerCsvInventario(catalogoACsv(originales.map((a) => ({ ...a, updatedAt: "2026-12-28T00:00:00Z" }))));
    if (!leido.ok) throw new Error(leido.error);
    expect(leido.filas.map((f) => [f.valores.sku, f.valores.name, f.valores.unit]))
      .toEqual(originales.map((a) => [a.sku, a.name, a.unit]));
    const p = planificarImportacion(leido.filas, new Map(originales.map((a) => [claveSku(a.sku), a])), { actualizarExistentes: true });
    expect(p.filas.map((f) => [f.accion, f.cambios])).toEqual(originales.map(() => ["omitir", []]));
  });

  it("un archivo exportado antes (comas y punto decimal) se sigue importando", () => {
    const antes = "\uFEFFsku,nombre,unidad,precio,iva_puntos_base,existencia,minimo,activo,actualizado\r\n" +
      'A-1,"Tubo 1,5""; corto",pieza,1250.50,1500,3,1,si,2026-12-28T00:00:00.000Z\r\n' +
      "'-20X,'=no es fórmula,pieza,0.05,,3,1,no,2026-12-28T00:00:00.000Z\r\n";
    expect(plan(antes).filas.map((f) => [f.sku, f.accion, f.cambios])).toEqual([["A-1", "omitir", []], ["-20X", "omitir", []]]);
  });
});
