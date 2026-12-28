import { describe, expect, it } from "vitest";
import { readImportFile } from "@/lib/contact-import";
import { leerArchivoCsv } from "@/lib/csv-archivo";
import { leerCsvInventario, planificarImportacion } from "@/lib/inventario-csv";
import { parseMoneyToCents } from "@/lib/money";

/** 131 — Lo que Excel en español le hace a un CSV entre abrirlo y volver a subirlo. */

/** Windows-1252: para las letras latinas, un byte igual a su punto de código. */
const ansi = (s: string) => new Blob([Uint8Array.from(s, (c) => c.charCodeAt(0))]);
const leer = async (b: Blob) => {
  const r = await leerArchivoCsv(b);
  if (!r.ok) throw new Error(r.error);
  return r;
};
const plan = (texto: string) => {
  const l = leerCsvInventario(texto);
  if (!l.ok) throw new Error(l.error);
  return planificarImportacion(l.filas, new Map(), { actualizarExistentes: false }).filas;
};

describe("codificación del archivo", () => {
  it("«CSV (delimitado por comas)» de Windows es ANSI: los acentos se conservan y se avisa", async () => {
    const r = await leer(ansi("sku;nombre;precio\r\nT-1;Tubería de cañón;8,5\r\n"));
    expect(r.codificacion).toBe("windows-1252");
    expect(plan(r.texto)[0]).toMatchObject({ accion: "crear", datos: { name: "Tubería de cañón", priceMinor: 850 } });
  });

  it("UTF-8 con y sin BOM", async () => {
    for (const bom of ["\uFEFF", ""]) {
      const r = await leer(new Blob([`${bom}nombre;telefono\r\nJosé;593 99 000 0000\r\n`]));
      expect(r.codificacion).toBe("utf-8");
      expect(readImportFile(r.texto)).toMatchObject({ ok: true, valid: [{ name: "José", phone: "593990000000" }] });
    }
  });

  it("UTF-16 con BOM («Texto Unicode», con tabuladores)", async () => {
    const texto = "\uFEFFsku\tnombre\tprecio\r\nT-1\tTubería\t8,50\r\n";
    const bytes = new Uint8Array(texto.length * 2);
    [...texto].forEach((c, i) => new DataView(bytes.buffer).setUint16(i * 2, c.charCodeAt(0), true));
    const r = await leer(new Blob([bytes]));
    expect(plan(r.texto)[0]).toMatchObject({ accion: "crear", datos: { name: "Tubería" } });
  });

  it("un libro de Excel renombrado a .csv no se lee como texto", async () => {
    for (const firma of [[0x50, 0x4b, 0x03, 0x04, 0, 0], [0xd0, 0xcf, 0x11, 0xe0, 0, 0]]) {
      await expect(leerArchivoCsv(new Blob([Uint8Array.from(firma)]))).resolves.toMatchObject({
        ok: false, error: expect.stringMatching(/CSV/),
      });
    }
  });
});

describe("números tal como los guarda Excel", () => {
  it("precio con coma decimal, IVA con % o coma", () => {
    expect(plan("sku;nombre;precio;iva\nA;Uno;8,50;15%\nB;Dos;8,5;12,5\n").map((f) => [f.datos?.priceMinor, f.datos?.taxRateBps]))
      .toEqual([[850, 1500], [850, 1250]]);
  });

  it("«1.234» y «1,234» se leen como hasta ahora (millares)", () => {
    expect(parseMoneyToCents("1.234")).toBe(123400);
    expect(parseMoneyToCents("1,234")).toBe(123400);
    expect(parseMoneyToCents("1.234,50")).toBe(123450);
  });

  it("un código en notación científica es error, no un SKU nuevo", () => {
    expect(plan("sku;nombre;precio\n7,86123E+12;Uno;1\n7.86123E+12;Dos;1\n")).toMatchObject([
      { accion: "error", error: expect.stringMatching(/Texto/) },
      { accion: "error", error: expect.stringMatching(/Texto/) },
    ]);
  });

  it("un teléfono en notación científica no entra como otro número", () => {
    expect(readImportFile("nombre;telefono\nAna;5,93991234567E+11\n")).toMatchObject({
      ok: true, valid: [], problems: [{ line: 2, reason: "notacion_cientifica" }],
    });
  });
});
