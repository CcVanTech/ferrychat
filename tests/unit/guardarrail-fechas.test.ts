import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 097 — Guardarraíl de fechas.
 *
 * Toda entrada de fecha pasa por `CampoFecha` (que es el único archivo donde
 * puede vivir un `input[type="date"]` oculto para abrir el selector nativo) y
 * toda salida pasa por `lib/fechas.ts` (nada de `toLocaleDateString` suelto por
 * pantallas).
 */

const RAIZ = join(import.meta.dirname, "..", "..", "src");
const PERMITIDO_TYPE_DATE = "src/components/ui/campo-fecha.tsx";
const PERMITIDO_LOCALE_DATE = "src/lib/fechas.ts";

function archivosFuente(dir: string): string[] {
  const salida: string[] = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) salida.push(...archivosFuente(ruta));
    else if (/\.(ts|tsx)$/.test(entrada.name)) salida.push(ruta);
  }
  return salida;
}

const FUENTES = archivosFuente(RAIZ).map((rutaAbs) => ({
  ruta: relative(join(RAIZ, ".."), rutaAbs).split("\\").join("/"),
  contenido: readFileSync(rutaAbs, "utf8"),
}));

function ocurrencias(patron: RegExp, permitido: string): string[] {
  const malos: string[] = [];
  for (const { ruta, contenido } of FUENTES) {
    if (ruta === permitido) continue;
    const lineas = contenido.split("\n");
    lineas.forEach((linea, i) => {
      if (patron.test(linea)) malos.push(`${ruta}:${i + 1}: ${linea.trim()}`);
    });
  }
  return malos;
}

describe("097 — guardarraíl de fechas", () => {
  it("solo CampoFecha puede tener un input type=date", () => {
    expect(ocurrencias(/type\s*=\s*["']date["']/, PERMITIDO_TYPE_DATE)).toEqual([]);
  });

  it("solo el formateador puede usar toLocaleDateString", () => {
    expect(ocurrencias(/toLocaleDateString\s*\(/, PERMITIDO_LOCALE_DATE)).toEqual([]);
  });
});
