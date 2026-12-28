import { describe, expect, it } from "vitest";
import {
  CLAVE_PANEL_FILTROS, FILTROS_INICIALES, aplicarFiltros, cantidadFiltrosActivos, chipsActivos,
  contarFacetas, guardarPanelVisibleEn, hayFiltros, leerPanelVisibleEn, limpiarTodo, precioAplicable,
  quitarChip, filtroIvaDe, validarPrecio, type ArticuloFiltrable, type FiltrosInventario,
} from "@/lib/inventario-filtros";

const AHORA = new Date(2026, 11, 7, 12, 0, 0);
const iso = (d: Date) => d.toISOString();

function art(p: Partial<ArticuloFiltrable> & { name: string }): ArticuloFiltrable {
  return {
    sku: p.name.toUpperCase().slice(0, 3), stock: 10, minimumStock: 2, active: true,
    priceMinor: 10000, taxRateBps: 1600, updatedAt: iso(AHORA), ...p,
  };
}

const CATALOGO = [
  art({ name: "Cable", sku: "CAB-1", stock: 50, priceMinor: 5000 }),                                   // normal, con IVA
  art({ name: "Martillo", sku: "MAR-1", stock: 2, priceMinor: 25000, taxRateBps: 0 }),                // bajo, sin IVA (0 %)
  art({ name: "Árbol de levas", sku: "ARB-1", stock: 0, priceMinor: 90000, taxRateBps: null }),       // agotado, sin IVA
  art({ name: "Pintura", sku: "PIN-1", stock: 8, active: false, priceMinor: 15000 }),                 // normal, inactivo
  art({ name: "Viejo", sku: "VIE-1", stock: 5, updatedAt: iso(new Date(2026, 0, 3)) }),               // normal, de enero
];

const con = (cambios: Partial<FiltrosInventario>): FiltrosInventario => ({ ...FILTROS_INICIALES, ...cambios });
const nombres = (xs: readonly ArticuloFiltrable[]) => xs.map((x) => x.name);
const filtrar = (f: FiltrosInventario) => nombres(aplicarFiltros(CATALOGO, f, { ahora: AHORA }));

describe("inventario — aplicar filtros", () => {
  it("sin filtros devuelve todo, activos e inactivos (lo que hacía la pantalla)", () => {
    expect(filtrar(FILTROS_INICIALES)).toHaveLength(5);
    expect(FILTROS_INICIALES.estado).toBe("todos");
  });

  it("disponibilidad: varias casillas se suman", () => {
    expect(filtrar(con({ disponibilidad: ["bajo"] }))).toEqual(["Martillo"]);
    expect(filtrar(con({ disponibilidad: ["bajo", "agotado"] }))).toEqual(["Martillo", "Árbol de levas"]);
  });

  it("estado: activos, inactivos o todos", () => {
    expect(filtrar(con({ estado: "inactivos" }))).toEqual(["Pintura"]);
    expect(filtrar(con({ estado: "activos" }))).toHaveLength(4);
  });

  it("IVA: sin definir, 0 % explícito, tarifas fijas y otra son distintas", () => {
    expect([null, 0, 500, 800, 1500, 1250].map((taxRateBps) => filtroIvaDe({ taxRateBps })))
      .toEqual(["sin", "0", "500", "800", "1500", "otro"]);
    expect(filtrar(con({ iva: ["sin"] }))).toEqual(["Árbol de levas"]);
    expect(filtrar(con({ iva: ["0"] }))).toEqual(["Martillo"]);
    expect(filtrar(con({ iva: ["0", "sin"] }))).toEqual(["Martillo", "Árbol de levas"]);
    expect(filtrar(con({ iva: ["otro"] }))).toEqual(["Cable", "Pintura", "Viejo"]);
    expect(filtrar(con({ iva: ["1500"] }))).toEqual([]);
  });

  it("precio: límites inclusivos, con uno solo o con ambos", () => {
    expect(filtrar(con({ precioMinMinor: 25000 }))).toEqual(["Martillo", "Árbol de levas"]);
    expect(filtrar(con({ precioMaxMinor: 5000 }))).toEqual(["Cable"]);
    expect(filtrar(con({ precioMinMinor: 5000, precioMaxMinor: 15000 }))).toEqual(["Cable", "Pintura", "Viejo"]);
  });

  it("fecha: «Este año» deja fuera lo de otro año, «Este mes» lo de enero", () => {
    expect(filtrar(con({ fecha: { tipo: "mes" } }))).not.toContain("Viejo");
    expect(filtrar(con({ fecha: { tipo: "año" } }))).toContain("Viejo");
  });

  it("el texto ignora acentos y se combina con las facetas", () => {
    expect(filtrar(con({ texto: "arbol" }))).toEqual(["Árbol de levas"]);
    expect(filtrar(con({ texto: "a", disponibilidad: ["agotado"] }))).toEqual(["Árbol de levas"]);
    expect(filtrar(con({ texto: "cab-1" }))).toEqual(["Cable"]);
  });

  it("no muta la lista original", () => {
    const copia = [...CATALOGO];
    aplicarFiltros(CATALOGO, con({ estado: "inactivos" }), { ahora: AHORA });
    expect(CATALOGO).toEqual(copia);
  });
});

describe("inventario — conteos por faceta", () => {
  it("sin filtros cuenta cada valor sobre todo el catálogo", () => {
    const c = contarFacetas(CATALOGO, FILTROS_INICIALES, AHORA);
    expect(c.disponibilidad).toEqual({ normal: 3, bajo: 1, agotado: 1 });
    expect(c.estado).toEqual({ activos: 4, inactivos: 1, todos: 5 });
    expect(c.iva).toEqual({ "1500": 0, "800": 0, "500": 0, "0": 1, sin: 1, otro: 3 });
  });

  it("el conteo de una faceta ignora su propio filtro pero respeta los demás", () => {
    const f = con({ disponibilidad: ["agotado"], estado: "activos" });
    const c = contarFacetas(CATALOGO, f, AHORA);
    // Disponibilidad ignora «agotado» pero respeta «activos» (Pintura queda fuera).
    expect(c.disponibilidad).toEqual({ normal: 2, bajo: 1, agotado: 1 });
    // Estado ignora «activos» pero respeta «agotado»: solo el árbol, activo.
    expect(c.estado).toEqual({ activos: 1, inactivos: 0, todos: 1 });
    // IVA respeta ambos.
    expect(c.iva).toEqual({ "1500": 0, "800": 0, "500": 0, "0": 0, sin: 1, otro: 0 });
  });

  it("el texto y el precio recortan todos los conteos", () => {
    const c = contarFacetas(CATALOGO, con({ texto: "ma" }), AHORA);
    expect(c.disponibilidad).toEqual({ normal: 0, bajo: 1, agotado: 0 });
    const p = contarFacetas(CATALOGO, con({ precioMaxMinor: 10000 }), AHORA);
    expect(p.estado.todos).toBe(2);
  });
});

describe("inventario — chips", () => {
  const dinero = (c: number) => `$${(c / 100).toFixed(2)}`;

  it("sin filtros no hay chips; el texto no cuenta", () => {
    expect(chipsActivos(FILTROS_INICIALES, dinero)).toEqual([]);
    expect(cantidadFiltrosActivos(con({ texto: "x" }))).toBe(0);
    expect(hayFiltros(con({ texto: "x" }))).toBe(true);
    expect(hayFiltros(con({ texto: "  " }))).toBe(false);
  });

  it("un chip por cada filtro activo, con su etiqueta", () => {
    const f = con({
      disponibilidad: ["bajo"], estado: "activos", iva: ["1500"],
      precioMinMinor: 1000, precioMaxMinor: 5000, fecha: { tipo: "hoy" },
    });
    expect(chipsActivos(f, dinero).map((c) => c.etiqueta)).toEqual([
      "Stock bajo", "Estado: Activos", "IVA 15 %", "Precio: $10.00 – $50.00", "Actualizado: Hoy",
    ]);
    expect(cantidadFiltrosActivos(f)).toBe(5);
  });

  it("precio con un solo límite", () => {
    expect(chipsActivos(con({ precioMinMinor: 1000 }), dinero)[0]!.etiqueta).toBe("Precio: desde $10.00");
    expect(chipsActivos(con({ precioMaxMinor: 1000 }), dinero)[0]!.etiqueta).toBe("Precio: hasta $10.00");
  });

  it("quitar un chip deja solo ese filtro en su valor inicial", () => {
    const f = con({
      disponibilidad: ["bajo", "agotado"], estado: "inactivos", iva: ["1500", "sin"],
      precioMinMinor: 1, precioMaxMinor: 2, fecha: { tipo: "hoy" }, texto: "x",
    });
    expect(quitarChip(f, "disp:bajo").disponibilidad).toEqual(["agotado"]);
    expect(quitarChip(f, "estado").estado).toBe("todos");
    expect(quitarChip(f, "iva:1500").iva).toEqual(["sin"]);
    const sinPrecio = quitarChip(f, "precio");
    expect([sinPrecio.precioMinMinor, sinPrecio.precioMaxMinor]).toEqual([null, null]);
    expect(quitarChip(f, "fecha").fecha).toEqual({ tipo: "todas" });
    expect(quitarChip(f, "desconocido")).toBe(f);
    expect(quitarChip(f, "estado").texto).toBe("x");
  });

  it("«Limpiar filtros» vuelve al estado inicial, texto incluido", () => {
    expect(limpiarTodo()).toEqual(FILTROS_INICIALES);
  });
});

describe("inventario — validar precio", () => {
  it("vacío es sin tope y aplicable", () => {
    const v = validarPrecio("", "  ");
    expect(v).toMatchObject({ minMinor: null, maxMinor: null, errorMin: null, errorMax: null, errorRango: null });
    expect(precioAplicable(v)).toBe(true);
  });

  it("lee montos con formato de moneda", () => {
    expect(validarPrecio("$1,250.50", "2 000").minMinor).toBe(125050);
    expect(validarPrecio("", "2 000").maxMinor).toBe(200000);
    expect(validarPrecio("10", "").minMinor).toBe(1000);
  });

  it("rechaza texto, negativos y rangos invertidos", () => {
    expect(validarPrecio("abc", "").errorMin).toMatch(/válido/);
    expect(validarPrecio("12abc", "").errorMin).toMatch(/válido/);
    expect(validarPrecio("", "-5").errorMax).toMatch(/negativo/);
    const r = validarPrecio("50", "10");
    expect(r.errorRango).toMatch(/mayor/);
    expect(precioAplicable(r)).toBe(false);
    expect(precioAplicable(validarPrecio("10", "10"))).toBe(true);
  });
});

describe("inventario — preferencia del panel", () => {
  const almacen = (v: string | null) => {
    const datos = new Map<string, string>();
    if (v !== null) datos.set(CLAVE_PANEL_FILTROS, v);
    return { datos, getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, x: string) => void datos.set(k, x) };
  };

  it("visible por defecto y con valores raros; solo «oculto» lo oculta", () => {
    expect(leerPanelVisibleEn(almacen(null))).toBe(true);
    expect(leerPanelVisibleEn(almacen("basura"))).toBe(true);
    expect(leerPanelVisibleEn(almacen("oculto"))).toBe(false);
  });

  it("guarda y vuelve a leer", () => {
    const a = almacen(null);
    guardarPanelVisibleEn(a, false);
    expect(leerPanelVisibleEn(a)).toBe(false);
    guardarPanelVisibleEn(a, true);
    expect(leerPanelVisibleEn(a)).toBe(true);
  });

  it("un almacén que lanza no rompe nada", () => {
    const roto = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(leerPanelVisibleEn(roto)).toBe(true);
    expect(() => guardarPanelVisibleEn(roto, false)).not.toThrow();
  });
});
