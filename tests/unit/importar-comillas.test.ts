import { describe, expect, it } from "vitest";
import { parseCsv, readImportFile } from "@/lib/contact-import";
import { leerArchivoCsv } from "@/lib/csv-archivo";
import {
  catalogoACsv, claveSku, leerCsvInventario, planificarImportacion, type ArticuloActual,
} from "@/lib/inventario-csv";

/** En una ferretería las pulgadas son constantes: una comilla en medio es un carácter más. */
const nombres = (csv: string) => {
  const leido = leerCsvInventario(csv);
  if (!leido.ok) throw new Error(leido.error);
  return leido.filas.map((f) => [f.valores.name, f.valores.price]);
};
const cabecera = "sku;nombre;unidad;precio\r\n";

describe("comillas al importar", () => {
  it.each(['Tubería 1/2" PVC', 'Codo ½"', 'Llave 3/4" x 1/2"', 'Broca 1/4""'])("«%s» escrito a mano no se come los separadores", (nombre) => {
    expect(nombres(`${cabecera}P-1;${nombre};pieza;8,50\r\n`)).toEqual([[nombre, "8,50"]]);
  });

  it("dos filas con pulgadas siguen siendo dos filas", () => {
    expect(nombres(`${cabecera}P-1;Tubo 1/2";pieza;8,50\nP-2;Codo 3/4";pieza;1,00\n`))
      .toEqual([['Tubo 1/2"', "8,50"], ['Codo 3/4"', "1,00"]]);
  });

  it.each(["utf-8", "windows-1252"] as const)("lo que escribe Excel en %s", async (codificacion) => {
    const texto = `${cabecera}P-1;"Tubería 1/2"" PVC";pieza;1234,50\r\n`;
    const bytes = codificacion === "utf-8" ? new TextEncoder().encode(texto) : Uint8Array.from(texto, (c) => c.charCodeAt(0));
    const leido = await leerArchivoCsv(new Blob([bytes]));
    if (!leido.ok) throw new Error(leido.error);
    expect(leido.codificacion).toBe(codificacion);
    expect(nombres(leido.texto)).toEqual([['Tubería 1/2" PVC', "1234,50"]]);
  });

  it("conserva separadores, comillas dobladas y saltos de línea entrecomillados", () => {
    expect(parseCsv('a;b;c\n"uno;\ndos ""x""";"";z')).toEqual([["a", "b", "c"], ['uno;\ndos "x"', "", "z"]]);
  });

  it("los espacios alrededor de las comillas no cuentan", () => {
    expect(parseCsv('a,b,c\n "uno, dos" , "tres",4')).toEqual([["a", "b", "c"], ["uno, dos", "tres", "4"]]);
  });

  it("con texto tras la comilla de cierre, el campo se toma como está escrito", () => {
    expect(parseCsv('a;b\n"Especial" 1/2";3\n"x" y;4')).toEqual([["a", "b"], ['"Especial" 1/2"', "3"], ['"x" y', "4"]]);
  });

  it("una comilla de apertura sin cierre es un error con su línea, no un archivo tragado", () => {
    const roto = `${cabecera}P-1;Uno;pieza;1\r\nP-2;"Sin cerrar;pieza;2\r\nP-3;Tres;pieza;3\r\n`;
    const error = expect.stringMatching(/línea 3.*comillas/i);
    expect(leerCsvInventario(roto)).toEqual({ ok: false, error });
    expect(readImportFile('nombre;telefono\nAna;593990000001\n"Luis;593990000002\n')).toEqual({ ok: false, error });
  });

  it("contactos: un apodo con comillas en medio se conserva", () => {
    const r = readImportFile('nombre;telefono\nJuan "Pepe" Ruiz;593990000001\nAna 2";593990000002\n');
    expect(r.ok && r.valid.map((v) => v.name)).toEqual(['Juan "Pepe" Ruiz', 'Ana 2"']);
  });

  it("exportar e importar esos nombres no cambia nada", () => {
    const originales = ['Tubería 1/2" PVC', 'Codo ½"', '"Especial" 1/2"', '"entre comillas"', '1/2"; reforzado'].map(
      (name, n): ArticuloActual => ({
        id: String(n), sku: `P-${n}"`, name, unit: "pieza", priceMinor: 123_450, taxRateBps: 1500, stock: 1, minimumStock: 0, active: true,
      })
    );
    const leido = leerCsvInventario(catalogoACsv(originales.map((a) => ({ ...a, updatedAt: "2026-12-28T00:00:00Z" }))));
    if (!leido.ok) throw new Error(leido.error);
    expect(leido.filas.map((f) => f.valores.name)).toEqual(originales.map((a) => a.name));
    const plan = planificarImportacion(leido.filas, new Map(originales.map((a) => [claveSku(a.sku), a])), { actualizarExistentes: true });
    expect(plan.filas.map((f) => [f.accion, f.cambios])).toEqual(originales.map(() => ["omitir", []]));
  });
});
