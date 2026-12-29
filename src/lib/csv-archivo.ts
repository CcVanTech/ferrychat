/**
 * 131 — Del archivo elegido al texto CSV, para los dos importadores. PURO.
 *
 * `file.text()` lee siempre UTF-8, y el «CSV (delimitado por comas)» de Excel en
 * Windows es Windows-1252: «Tubería» llegaba rota. Un archivo que no es UTF-8
 * válido se lee como Windows-1252 y quien llama lo AVISA antes de importar.
 */

export type Codificacion = "utf-8" | "utf-16" | "windows-1252";

export const AVISO_ANSI =
  "El archivo no venía en UTF-8 y se leyó como lo guarda Excel en Windows. Revisa los acentos y las eñes antes de importar.";

const ES_LIBRO = "Es un libro de Excel, no un CSV. En Excel usa «Guardar como» y elige «CSV UTF-8».";

export type TextoDeArchivo =
  | { ok: true; texto: string; codificacion: Codificacion }
  | { ok: false; error: string };

export async function leerArchivoCsv(archivo: Blob): Promise<TextoDeArchivo> {
  const bytes = await archivo.arrayBuffer().then((b) => new Uint8Array(b), () => null);
  if (!bytes) return { ok: false, error: "No se pudo leer el archivo." };
  const [a, b] = bytes;
  // .xlsx es un ZIP («PK»); .xls, un compuesto OLE.
  if ((a === 0x50 && b === 0x4b && bytes[2] === 0x03) || (a === 0xd0 && b === 0xcf)) return { ok: false, error: ES_LIBRO };
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) {
    return { ok: true, texto: new TextDecoder(a === 0xff ? "utf-16le" : "utf-16be").decode(bytes), codificacion: "utf-16" };
  }
  if (bytes.includes(0)) return { ok: false, error: "El archivo no es un CSV de texto." };
  try {
    return { ok: true, texto: new TextDecoder("utf-8", { fatal: true }).decode(bytes), codificacion: "utf-8" };
  } catch {
    return { ok: true, texto: new TextDecoder("windows-1252").decode(bytes), codificacion: "windows-1252" };
  }
}

/** Un solo archivo y de texto. Por extensión: Windows da a los CSV tipos MIME dispares. */
export function validarSeleccion<T extends { name: string }>(
  archivos: ArrayLike<T>
): { ok: true; archivo: T } | { ok: false; error: string } | null {
  const [archivo] = Array.from(archivos);
  if (!archivo) return null;
  if (archivos.length > 1) return { ok: false, error: "Elige un solo archivo a la vez." };
  if (/\.(xlsx|xlsm|xls|ods|numbers)$/i.test(archivo.name)) return { ok: false, error: ES_LIBRO };
  if (!/\.(csv|txt)$/i.test(archivo.name)) return { ok: false, error: `«${archivo.name}» no es un archivo CSV.` };
  return { ok: true, archivo };
}

/** «850 B», «12 KB», «1.2 MB». */
export function textoTamano(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** Lo que Excel escribe cuando un número largo quedó en una celda «General»: 5,93991E+11. */
export const esNotacionCientifica = (valor: string): boolean => /^\s*\d+([.,]\d+)?[eE]\+\d+\s*$/.test(valor);

/**
 * La plantilla, para que Excel en español la abra en columnas: separador `;`
 * (su separador de listas), BOM (si no, rompe los acentos) y CRLF. Sin la línea
 * `sep=;`: con ella Excel ignora el BOM y la pierde al guardar.
 */
export function armarPlantilla(filas: string[][]): string {
  return `\uFEFF${filas.map((f) => f.join(";")).join("\r\n")}\r\n`;
}

export const hrefPlantilla = (csv: string): string => `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
