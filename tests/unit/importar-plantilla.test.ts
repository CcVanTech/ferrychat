import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { eventosDeArchivo, SelectorArchivo } from "@/components/ui/selector-archivo";
import { COLUMNAS_CONTACTOS, plantillaContactos, readImportFile } from "@/lib/contact-import";
import { leerArchivoCsv, textoTamano } from "@/lib/csv-archivo";
import {
  catalogoACsv, COLUMNAS_INVENTARIO, leerCsvInventario, plantillaInventario, planificarImportacion,
} from "@/lib/inventario-csv";

/** 131 — Plantillas (ida y vuelta) y selector de archivo. */

const plan = (csv: string) => {
  const l = leerCsvInventario(csv);
  if (!l.ok) throw new Error(l.error);
  return planificarImportacion(l.filas, new Map(), { actualizarExistentes: false });
};
/** Como se descarga y se vuelve a subir: por bytes. */
const subida = async (csv: string) => {
  const r = await leerArchivoCsv(new Blob([csv]));
  if (!r.ok) throw new Error(r.error);
  return r.texto;
};

describe("plantilla de inventario", () => {
  it("sale para Excel en español: BOM, punto y coma, CRLF y las columnas pedidas", () => {
    const csv = plantillaInventario();
    expect(csv.startsWith("\uFEFFsku;nombre;unidad;precio;iva;existencia;minimo;activo\r\n")).toBe(true);
    expect(COLUMNAS_INVENTARIO.filter((c) => c.obligatoria).map((c) => c.columna)).toEqual(["sku", "nombre", "precio"]);
  });

  it("recién descargada pasa sin errores y no importa los ejemplos", async () => {
    const p = plan(await subida(plantillaInventario()));
    expect(p.resumen).toEqual({ nuevas: 0, actualizan: 0, omitidas: 2, invalidas: 0, filas: 2 });
    expect(p.filas[0]!.aviso).toMatch(/ejemplo/);
  });

  it("con SKU propios, sus valores se leen (iva 15 y vacía, coma decimal)", async () => {
    const p = plan((await subida(plantillaInventario())).replace(/EJEMPLO-/g, "MIO-"));
    expect(p.filas.map((f) => [f.accion, f.datos?.priceMinor, f.datos?.taxRateBps, f.datos?.stock])).toEqual([
      ["crear", 850, 1500, 10], ["crear", 1200, null, 0],
    ]);
  });

  it("exportar → importar no pierde nada", async () => {
    const articulo = {
      sku: "T-1", name: "Tubería; 1/2\"", unit: "pieza", priceMinor: 123450, taxRateBps: 1500,
      stock: 4, minimumStock: 1, active: true, updatedAt: new Date("2026-01-02T00:00:00Z"),
    };
    const { updatedAt: _, ...datos } = articulo;
    expect(plan(await subida(catalogoACsv([articulo]))).filas[0]).toMatchObject({ accion: "crear", datos });
  });
});

describe("plantilla de contactos", () => {
  it("recién descargada pasa y no importa los ejemplos", async () => {
    const csv = plantillaContactos();
    expect(csv.startsWith("\uFEFFnombre;apellido;telefono;cedula;correo;ciudad\r\n")).toBe(true);
    expect(COLUMNAS_CONTACTOS.map((c) => c.columna)).toEqual(["nombre", "apellido", "telefono", "cedula", "correo", "ciudad"]);
    const r = readImportFile(await subida(csv));
    expect(r).toMatchObject({ ok: true, total: 2, valid: [] });
    expect(r.ok && r.problems.map((p) => p.reason)).toEqual(["ejemplo", "ejemplo"]);
  });

  it("los teléfonos de ejemplo son válidos para una persona con otro nombre", () => {
    const r = readImportFile(plantillaContactos().replace(/EJEMPLO /g, "").replace("Borra esta fila", "Paz"));
    expect(r.ok && r.valid.map((v) => v.phone)).toEqual(["593990000000", "593990000001"]);
  });
});

describe("selector de archivo", () => {
  const archivo = (name: string) => new File(["a"], name);
  const montar = (deshabilitado = false) => {
    const onArchivo = vi.fn();
    const onRechazo = vi.fn();
    return { onArchivo, onRechazo, ...eventosDeArchivo({ deshabilitado, onArchivo, onRechazo }) };
  };
  const soltar = (files: File[]) => ({ preventDefault: vi.fn(), dataTransfer: { files } }) as never;

  it("arrastrar: toma el archivo y no deja que el navegador lo abra", () => {
    const s = montar();
    const e = { preventDefault: vi.fn(), dataTransfer: { files: [archivo("a.csv")] } };
    s.onDrop(e as never);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(s.onArchivo).toHaveBeenCalledOnce();
  });

  it("rechaza varios archivos, un tipo que no toca y un libro de Excel, con motivo", () => {
    const s = montar();
    s.onDrop(soltar([archivo("a.csv"), archivo("b.csv")]));
    s.onDrop(soltar([archivo("foto.png")]));
    s.onDrop(soltar([archivo("lista.XLSX")]));
    expect(s.onArchivo).not.toHaveBeenCalled();
    expect(s.onRechazo.mock.calls.map((c) => c[0])).toEqual([
      expect.stringMatching(/un solo archivo/), expect.stringMatching(/no es un archivo CSV/), expect.stringMatching(/CSV UTF-8/),
    ]);
  });

  it("limpia el input para poder repetir el mismo archivo", () => {
    const s = montar();
    const target = { files: [archivo("a.csv")], value: "C:\\a.csv" };
    s.onChange({ target } as never);
    expect(target.value).toBe("");
    expect(s.onArchivo).toHaveBeenCalledOnce();
  });

  it("deshabilitado no recibe nada", () => {
    const s = montar(true);
    s.onDrop(soltar([archivo("a.csv")]));
    expect(s.onArchivo).not.toHaveBeenCalled();
    expect(s.onRechazo).not.toHaveBeenCalled();
  });

  const pintar = (props: Partial<Parameters<typeof SelectorArchivo>[0]>) => renderToStaticMarkup(createElement(SelectorArchivo, {
    nombreAccesible: "Archivo CSV de prueba", archivo: null, onArchivo: () => {}, onRechazo: () => {}, ...props,
  }));

  it("teclado: manda un botón; el input nativo queda fuera del orden y con nombre", () => {
    const html = pintar({});
    expect(html).toMatch(/<input[^>]*aria-label="Archivo CSV de prueba"[^>]*tabindex="-1"[^>]*class="sr-only"/);
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Elegir archivo CSV<\/button>/);
    expect(html).toContain("o arrástralo aquí");
  });

  it("elegido, leyendo y con error", () => {
    expect(pintar({ archivo: { name: "lista.csv", size: 2048 } })).toMatch(/lista\.csv.*2 KB.*Cambiar archivo/);
    expect(pintar({ leyendo: true })).toMatch(/<button[^>]*disabled=""[\s\S]*role="status"/);
    expect(pintar({ error: "No vale" })).toContain('role="alert"');
    expect(textoTamano(12)).toBe("12 B");
  });
});
