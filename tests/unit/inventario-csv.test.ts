import { describe, expect, it } from "vitest";
import {
  catalogoACsv, celdaTexto, claveSku, leerCsvInventario, movimientosACsv, nombreArchivoConFecha,
  normalizarSku, planificarImportacion, type ArticuloActual,
} from "@/lib/inventario-csv";
import { parseCsv } from "@/lib/contact-import";

const existente = (o: Partial<ArticuloActual> = {}): ArticuloActual => ({
  id: "sku_1", sku: "TOR-1", name: "Tornillo", unit: "pieza", priceMinor: 1000, taxRateBps: 1600,
  stock: 5, minimumStock: 1, active: true, ...o,
});
const mapa = (...items: ArticuloActual[]) => new Map(items.map((i) => [claveSku(i.sku), i]));
const leer = (csv: string) => {
  const l = leerCsvInventario(csv);
  if (!l.ok) throw new Error(l.error);
  return l.filas;
};

describe("leerCsvInventario", () => {
  it("lee cabeceras con alias, acentos y BOM", () => {
    const l = leerCsvInventario("﻿SKU;Nombre;Precio;Mínimo\nA-1;Clavo;12,50;3\n");
    expect(l.ok && l.filas[0]).toEqual({ linea: 2, valores: { sku: "A-1", name: "Clavo", price: "12,50", minimum: "3" } });
  });
  it("rechaza vacío, solo cabecera, sin columnas obligatorias y demasiadas filas", () => {
    expect(leerCsvInventario("  \n ")).toMatchObject({ ok: false, error: expect.stringMatching(/vacío/) });
    expect(leerCsvInventario("sku,nombre,precio\n")).toMatchObject({ ok: false, error: expect.stringMatching(/solo trae la cabecera/) });
    expect(leerCsvInventario("sku,nombre\nA,B\n")).toMatchObject({ ok: false, error: expect.stringMatching(/precio/) });
    const grande = `sku,nombre,precio\n${Array.from({ length: 5001 }, (_, i) => `S${i},N,1`).join("\n")}`;
    expect(leerCsvInventario(grande)).toMatchObject({ ok: false, error: expect.stringMatching(/máximo/) });
  });
});

describe("normalizar SKU", () => {
  it("recorta y colapsa espacios; la clave ignora mayúsculas", () => {
    expect(normalizarSku("  AB   12 ")).toBe("AB 12");
    expect(claveSku(" ab  12")).toBe(claveSku("AB 12"));
  });
});

describe("planificarImportacion", () => {
  it("crea un SKU nuevo con defaults y la existencia como inicial", () => {
    const p = planificarImportacion(leer("sku,nombre,precio,existencia\nN-1,Nuevo,10.5,7\n"), mapa(), { actualizarExistentes: false });
    expect(p.filas[0]).toMatchObject({
      accion: "crear",
      datos: { sku: "N-1", name: "Nuevo", unit: "pieza", priceMinor: 1050, taxRateBps: null, stock: 7, minimumStock: 0, active: true },
    });
    expect(p.resumen).toEqual({ nuevas: 1, actualizan: 0, omitidas: 0, invalidas: 0, filas: 1 });
  });

  it("existente con cambios: actualiza solo con el permiso; si no, omite y conserva los cambios para informar", () => {
    const filas = leer("sku,nombre,precio\ntor-1 ,Tornillo grande,15\n");
    const con = planificarImportacion(filas, mapa(existente()), { actualizarExistentes: true });
    expect(con.filas[0]).toMatchObject({ accion: "actualizar", sku: "TOR-1", itemId: "sku_1", datos: { name: "Tornillo grande", priceMinor: 1500, stock: 5 } });
    expect(con.filas[0]!.cambios.map((c) => c.campo)).toEqual(["nombre", "precio"]);
    expect(con.filas[0]!.cambios[1]).toEqual({ campo: "precio", actual: 1000, nuevo: 1500 });
    const sin = planificarImportacion(filas, mapa(existente()), { actualizarExistentes: false });
    expect(sin.filas[0]).toMatchObject({ accion: "omitir" });
    expect(sin.filas[0]!.datos).toBeUndefined();
    expect(sin.resumen).toMatchObject({ actualizan: 0, omitidas: 1 });
  });

  it("existente idéntico se omite sin cambios; la existencia del archivo se ignora con aviso", () => {
    const igual = planificarImportacion(leer("sku,nombre,precio\nTOR-1,Tornillo,10\n"), mapa(existente()), { actualizarExistentes: true });
    expect(igual.filas[0]).toMatchObject({ accion: "omitir", aviso: "sin cambios" });
    const conStock = planificarImportacion(leer("sku,nombre,precio,existencia\nTOR-1,Tornillo,10,99\n"), mapa(existente()), { actualizarExistentes: true });
    expect(conStock.filas[0]).toMatchObject({ accion: "omitir" });
    expect(conStock.filas[0]!.aviso).toMatch(/existencia/);
  });

  it("fila inválida es error de esa fila y no frena las demás", () => {
    const p = planificarImportacion(
      leer("sku,nombre,precio,iva_puntos_base,activo\nA,Uno,abc,,\nB,Dos,5,20000,\nC,Tres,5,,quizá\nD,Cuatro,5,1600,no\n,Sin sku,5,,\n"),
      mapa(), { actualizarExistentes: false });
    expect(p.filas.map((f) => f.accion)).toEqual(["error", "error", "error", "crear", "error"]);
    expect(p.filas[0]!.error).toMatch(/precio/);
    expect(p.filas[1]!.error).toMatch(/IVA/);
    expect(p.filas[2]!.error).toMatch(/activo/);
    expect(p.filas[3]!.datos).toMatchObject({ taxRateBps: 1600, active: false });
    expect(p.resumen).toEqual({ nuevas: 1, actualizan: 0, omitidas: 0, invalidas: 4, filas: 5 });
  });

  it("SKU nuevo sin nombre o sin precio es error", () => {
    const p = planificarImportacion(leer("sku,nombre,precio\nA,,5\nB,Dos,\n"), mapa(), { actualizarExistentes: false });
    expect(p.filas.map((f) => f.error)).toEqual(["falta el nombre", "falta el precio"]);
  });

  it("SKU duplicado dentro del archivo (sin importar mayúsculas): la segunda fila es error, no dos altas", () => {
    const p = planificarImportacion(leer("sku,nombre,precio\nDUP,Uno,1\ndup ,Dos,2\n"), mapa(), { actualizarExistentes: true });
    expect(p.filas.map((f) => f.accion)).toEqual(["crear", "error"]);
    expect(p.filas[1]!.error).toMatch(/fila 2/);
    expect(p.resumen.nuevas).toBe(1);
  });

  it("resumen mixto cuadra con las filas", () => {
    const p = planificarImportacion(
      leer("sku,nombre,precio\nN,Nuevo,1\nTOR-1,Cambiado,1\nX,,\n"), mapa(existente()), { actualizarExistentes: true });
    expect(p.resumen).toEqual({ nuevas: 1, actualizan: 1, omitidas: 0, invalidas: 1, filas: 3 });
  });
});

describe("exportar", () => {
  it("catálogo: BOM, cabecera, precio decimal y booleano; lo exportado se vuelve a leer", () => {
    const csv = catalogoACsv([{
      sku: "A,1", name: 'Tornillo "grande"', unit: "pieza", priceMinor: 12550, taxRateBps: null,
      stock: 3, minimumStock: 1, active: false, updatedAt: new Date("2026-01-02T03:04:05Z"),
    }]);
    expect(csv.startsWith("﻿sku,nombre,unidad,precio,iva_puntos_base,existencia,minimo,activo,actualizado\r\n")).toBe(true);
    const tabla = parseCsv(csv);
    expect(tabla[1]).toEqual(["A,1", 'Tornillo "grande"', "pieza", "125.50", "", "3", "1", "no", "2026-01-02T03:04:05.000Z"]);
    const l = leerCsvInventario(csv);
    expect(l.ok && planificarImportacion(l.filas, mapa(), { actualizarExistentes: false }).filas[0]).toMatchObject({
      accion: "crear", datos: { sku: "A,1", priceMinor: 12550, active: false },
    });
  });
  it("neutraliza fórmulas en texto pero deja intactos los deltas negativos", () => {
    expect(celdaTexto("=SUMA(A1)")).toBe("'=SUMA(A1)");
    const csv = movimientosACsv([{
      createdAt: "2026-01-02T00:00:00Z", itemName: "@x", itemSku: "S", kind: "ajuste",
      quantityDelta: -4, stockAfter: 1, reason: "Merma", actor: null,
    }]);
    expect(parseCsv(csv)[1]).toEqual(["2026-01-02T00:00:00.000Z", "'@x", "S", "ajuste", "-4", "1", "Merma", ""]);
  });
  it("nombre de archivo con fecha", () => {
    expect(nombreArchivoConFecha("inventario", new Date("2026-12-05T10:00:00Z"))).toBe("inventario-2026-12-05.csv");
    // 21:00 del día 4 en Guayaquil es el 5 en UTC.
    expect(nombreArchivoConFecha("inventario", new Date("2026-12-05T02:00:00Z"), "America/Guayaquil")).toBe("inventario-2026-12-04.csv");
  });
});

describe("128 · unidad de la columna de IVA al importar", () => {
  const importar = (cabecera: string, valor: string) => {
    const lectura = leerCsvInventario(`sku,nombre,precio,${cabecera}\nA-1,Uno,10,"${valor}"\n`);
    if (!lectura.ok) return { error: lectura.error };
    const fila = planificarImportacion(lectura.filas, new Map(), { actualizarExistentes: true }).filas[0]!;
    return fila.accion === "crear" ? { bps: fila.datos!.taxRateBps } : { error: fila.error };
  };

  it.each(["iva", "impuesto", "IVA"])("«%s» va en porcentaje: 15 es 15 %%, no 0,15 %%", (cabecera) => {
    expect(importar(cabecera, "15")).toEqual({ bps: 1500 });
  });

  it.each([["15 %", 1500], ["15%", 1500], ["12,5", 1250], ["12.5", 1250], ["0", 0], ["100", 10_000], ["", null]])(
    "iva «%s» → %s", (valor, bps) => expect(importar("iva", valor)).toEqual({ bps }),
  );

  it.each(["iva_puntos_base", "iva_bps"])("«%s» sigue en puntos base", (cabecera) => {
    expect(importar(cabecera, "1500")).toEqual({ bps: 1500 });
    expect(importar(cabecera, "15")).toEqual({ bps: 15 });
    expect(importar(cabecera, "12,5").error).toContain("entero");
  });

  it("más de 100 rechaza la fila diciendo la unidad", () => {
    expect(importar("iva", "1500").error).toMatch(/«iva» va en porcentaje.*iva_puntos_base/);
    expect(importar("impuesto", "100.01").error).toMatch(/«impuesto» va en porcentaje/);
    for (const malo of ["-1", "12.555", "quince", "%"]) expect(importar("iva", malo).error, malo).toMatch(/porcentaje/);
  });

  it.each(["iva,iva_puntos_base", "impuesto,iva_bps"])("rechaza el archivo con las dos unidades (%s)", (cabeceras) => {
    const lectura = leerCsvInventario(`sku,nombre,precio,${cabeceras}\nA-1,Uno,10,15,1500\n`);
    expect(lectura).toMatchObject({ ok: false, error: expect.stringMatching(/porcentaje.*puntos base/) });
  });

  it("al actualizar, la celda vacía no toca y la vista previa enseña el cambio en puntos base para formatearlo", () => {
    const actual = { id: "i", sku: "A-1", name: "Uno", unit: "pieza", priceMinor: 1000, taxRateBps: 1500, stock: 0, minimumStock: 0, active: true };
    const plan = (valor: string) => {
      const lectura = leerCsvInventario(`sku,nombre,precio,iva\nA-1,Uno,10,${valor}\n`);
      if (!lectura.ok) throw new Error(lectura.error);
      return planificarImportacion(lectura.filas, new Map([["a-1", actual]]), { actualizarExistentes: true }).filas[0]!;
    };
    expect(plan("").accion).toBe("omitir");
    expect(plan("15").accion).toBe("omitir");
    expect(plan("8").cambios).toEqual([{ campo: "iva", actual: 1500, nuevo: 800 }]);
  });

  it("exportar e importar no cambia nada", () => {
    const items = [null, 0, 1500, 1250].map((taxRateBps, i) => ({
      id: `i${i}`, sku: `S-${i}`, name: `N ${i}`, unit: "pieza", priceMinor: 123_450, taxRateBps,
      stock: 3, minimumStock: 1, active: true, updatedAt: new Date(0),
    }));
    const lectura = leerCsvInventario(catalogoACsv(items));
    if (!lectura.ok) throw new Error(lectura.error);
    const existentes = new Map(items.map(({ updatedAt: _, ...a }) => [claveSku(a.sku), a]));
    const plan = planificarImportacion(lectura.filas, existentes, { actualizarExistentes: true });
    expect(plan.resumen).toMatchObject({ omitidas: 4, actualizan: 0, nuevas: 0, invalidas: 0 });
    const nuevas = planificarImportacion(lectura.filas, new Map(), { actualizarExistentes: true });
    expect(nuevas.filas.map((f) => f.datos!.taxRateBps)).toEqual([null, 0, 1500, 1250]);
  });
});
