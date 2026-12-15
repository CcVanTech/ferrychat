/**
 * 081 — Foto de artículo: lógica PURA (sin imports de servidor ni del navegador),
 * compartida por el servidor (valida y limpia) y el cliente (cálculo de la
 * reducción). La reducción con canvas vive en `inventario-imagen-cliente.ts`.
 */

/** Tope de la foto ya reducida que acepta el servidor. */
export const MAX_BYTES_IMAGEN = 1_000_000;
/** Lado máximo (ancho o alto) que acepta el servidor. */
export const MAX_LADO_IMAGEN = 2048;
/** Lado largo al que el navegador reduce la foto antes de subirla. */
export const LADO_OBJETIVO = 640;
/** Peso al que apunta la reducción (se baja la calidad en pasos hasta alcanzarlo). */
export const BYTES_OBJETIVO = 150_000;
/** Peso máximo del archivo de origen que el navegador intenta decodificar. */
export const MAX_BYTES_ORIGEN = 12 * 1024 * 1024;
/** Calidades que se prueban, de la preferida a la mínima aceptable. */
export const ESCALONES_CALIDAD = [0.82, 0.74, 0.66, 0.6] as const;

export type TipoImagen = "jpeg" | "png" | "webp";

export const MIME_DE_IMAGEN: Record<TipoImagen, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** 081 — URL de la foto de un artículo (se sirve con `GET /api/media/[assetId]`), o null sin foto. */
export function urlDeImagenDeArticulo(imageAssetId: string | null | undefined): string | null {
  return imageAssetId ? `/api/media/${encodeURIComponent(imageAssetId)}` : null;
}

const ascii = (b: Uint8Array, desde: number, largo: number): string => {
  let s = "";
  for (let i = desde; i < desde + largo && i < b.length; i++) s += String.fromCharCode(b[i]!);
  return s;
};
const u16be = (b: Uint8Array, i: number): number => (b[i]! << 8) | b[i + 1]!;
const u32be = (b: Uint8Array, i: number): number =>
  ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const u32le = (b: Uint8Array, i: number): number =>
  ((b[i + 3]! << 24) | (b[i + 2]! << 16) | (b[i + 1]! << 8) | b[i]!) >>> 0;
const u24le = (b: Uint8Array, i: number): number => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Tipo por magic bytes; el MIME o el nombre que declare el cliente no cuentan. */
export function sniffImagen(bytes: Uint8Array): TipoImagen | "unsupported" {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && FIRMA_PNG.every((v, i) => bytes[i] === v)) return "png";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "webp";
  return "unsupported";
}

export type Dimensiones = { ancho: number; alto: number };

/** Recorre los segmentos de un JPEG hasta SOS. `null` si está truncado o mal formado. */
function segmentosJpeg(
  b: Uint8Array
): { segmentos: { marcador: number; inicio: number; fin: number }[]; sos: number } | null {
  const segmentos: { marcador: number; inicio: number; fin: number }[] = [];
  let i = 2;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null;
    // Relleno 0xFF permitido antes del marcador.
    while (b[i + 1] === 0xff && i + 1 < b.length) i++;
    const marcador = b[i + 1]!;
    if (marcador === 0xda) return { segmentos, sos: i };
    // Marcadores sin longitud: TEM, RSTn, SOI.
    if (marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd8)) {
      segmentos.push({ marcador, inicio: i, fin: i + 2 });
      i += 2;
      continue;
    }
    if (marcador === 0xd9) return null; // EOI antes de SOS: sin imagen
    if (i + 3 >= b.length) return null;
    const largo = u16be(b, i + 2);
    if (largo < 2 || i + 2 + largo > b.length) return null;
    segmentos.push({ marcador, inicio: i, fin: i + 2 + largo });
    i += 2 + largo;
  }
  return null;
}

function dimensionesJpeg(b: Uint8Array): Dimensiones | null {
  const r = segmentosJpeg(b);
  if (!r) return null;
  for (const s of r.segmentos) {
    const m = s.marcador;
    const esSof = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
    if (!esSof) continue;
    if (s.fin - s.inicio < 9) return null;
    const alto = u16be(b, s.inicio + 5);
    const ancho = u16be(b, s.inicio + 7);
    return ancho > 0 && alto > 0 ? { ancho, alto } : null;
  }
  return null;
}

function dimensionesPng(b: Uint8Array): Dimensiones | null {
  // Firma (8) + longitud (4) + «IHDR» (4) + ancho (4) + alto (4)
  if (b.length < 24 || ascii(b, 12, 4) !== "IHDR") return null;
  const ancho = u32be(b, 16);
  const alto = u32be(b, 20);
  return ancho > 0 && alto > 0 ? { ancho, alto } : null;
}

type ChunkWebp = { tipo: string; inicio: number; datos: number; largo: number; fin: number };

/** Chunks de un RIFF/WebP. `null` si algún chunk se sale del archivo. */
function chunksWebp(b: Uint8Array): ChunkWebp[] | null {
  const chunks: ChunkWebp[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const largo = u32le(b, i + 4);
    const fin = i + 8 + largo + (largo % 2);
    // El relleno final del último chunk puede faltar en archivos recortados con cuidado.
    if (i + 8 + largo > b.length) return null;
    chunks.push({ tipo: ascii(b, i, 4), inicio: i, datos: i + 8, largo, fin: Math.min(fin, b.length) });
    i = fin;
  }
  return chunks.length > 0 ? chunks : null;
}

function dimensionesWebp(b: Uint8Array): Dimensiones | null {
  const chunks = chunksWebp(b);
  if (!chunks) return null;
  for (const c of chunks) {
    if (c.tipo === "VP8X" && c.largo >= 10) {
      return { ancho: u24le(b, c.datos + 4) + 1, alto: u24le(b, c.datos + 7) + 1 };
    }
    if (c.tipo === "VP8 " && c.largo >= 10) {
      if (b[c.datos + 3] !== 0x9d || b[c.datos + 4] !== 0x01 || b[c.datos + 5] !== 0x2a) return null;
      const ancho = (b[c.datos + 6]! | (b[c.datos + 7]! << 8)) & 0x3fff;
      const alto = (b[c.datos + 8]! | (b[c.datos + 9]! << 8)) & 0x3fff;
      return ancho > 0 && alto > 0 ? { ancho, alto } : null;
    }
    if (c.tipo === "VP8L" && c.largo >= 5) {
      if (b[c.datos] !== 0x2f) return null;
      const bits = u32le(b, c.datos + 1);
      return { ancho: (bits & 0x3fff) + 1, alto: ((bits >>> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

/** Ancho y alto leídos de la cabecera; `null` si el archivo está truncado o es ilegible. Nunca lanza. */
export function dimensionesDeImagen(bytes: Uint8Array, tipo: TipoImagen): Dimensiones | null {
  try {
    if (tipo === "jpeg") return dimensionesJpeg(bytes);
    if (tipo === "png") return dimensionesPng(bytes);
    return dimensionesWebp(bytes);
  } catch {
    return null;
  }
}

function unir(partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((n, p) => n + p.length, 0);
  const salida = new Uint8Array(total);
  let o = 0;
  for (const p of partes) {
    salida.set(p, o);
    o += p.length;
  }
  return salida;
}

/** JPEG: fuera APP1 (Exif/XMP), APP13 (IPTC) y COM; el resto (JFIF, ICC en APP2, tablas) se conserva. */
function limpiarJpeg(b: Uint8Array): Uint8Array | null {
  const r = segmentosJpeg(b);
  if (!r) return null;
  const partes: Uint8Array[] = [b.subarray(0, 2)];
  for (const s of r.segmentos) {
    if (s.marcador === 0xe1 || s.marcador === 0xed || s.marcador === 0xfe) continue;
    partes.push(b.subarray(s.inicio, s.fin));
  }
  partes.push(b.subarray(r.sos));
  return unir(partes);
}

const CHUNKS_PNG_FUERA = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

/** PNG: fuera los chunks auxiliares de metadatos; IHDR, PLTE, IDAT, IEND, tRNS, gAMA, cHRM, sRGB, iCCP se quedan. */
function limpiarPng(b: Uint8Array): Uint8Array | null {
  const partes: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  let vistoIend = false;
  while (i + 12 <= b.length) {
    const largo = u32be(b, i);
    const fin = i + 12 + largo;
    if (fin > b.length) return null;
    const tipo = ascii(b, i + 4, 4);
    if (!CHUNKS_PNG_FUERA.has(tipo)) partes.push(b.subarray(i, fin));
    i = fin;
    if (tipo === "IEND") {
      vistoIend = true;
      break;
    }
  }
  return vistoIend ? unir(partes) : null;
}

/** WebP: fuera `EXIF` y `XMP `; se apagan sus flags en VP8X y se recalcula el tamaño RIFF. */
function limpiarWebp(b: Uint8Array): Uint8Array | null {
  const chunks = chunksWebp(b);
  // Sin chunk de imagen no hay nada que mostrar: es un archivo cortado entre chunks.
  if (!chunks || !chunks.some((c) => c.tipo === "VP8 " || c.tipo === "VP8L" || c.tipo === "ANMF")) return null;
  const partes: Uint8Array[] = [];
  for (const c of chunks) {
    if (c.tipo === "EXIF" || c.tipo === "XMP ") continue;
    const trozo = b.slice(c.inicio, c.fin);
    if (c.tipo === "VP8X" && c.largo >= 1) trozo[8] = trozo[8]! & ~0x0c;
    partes.push(trozo);
  }
  const cuerpo = unir(partes);
  const salida = new Uint8Array(12 + cuerpo.length);
  salida.set(b.subarray(0, 12));
  salida.set(cuerpo, 12);
  const riff = salida.length - 8;
  salida[4] = riff & 0xff;
  salida[5] = (riff >>> 8) & 0xff;
  salida[6] = (riff >>> 16) & 0xff;
  salida[7] = (riff >>> 24) & 0xff;
  return salida;
}

/**
 * Quita los metadatos (Exif con GPS, XMP, IPTC, comentarios) SIN recodificar:
 * los píxeles no se tocan. `null` si el archivo está corrupto o truncado.
 */
export function limpiarMetadatos(bytes: Uint8Array, tipo: TipoImagen): Uint8Array | null {
  try {
    if (tipo === "jpeg") return limpiarJpeg(bytes);
    if (tipo === "png") return limpiarPng(bytes);
    return limpiarWebp(bytes);
  } catch {
    return null;
  }
}

/** Dimensiones tras reducir: lado largo ≤ `LADO_OBJETIVO`, proporción conservada, sin ampliar. */
export function dimensionObjetivo(ancho: number, alto: number, lado: number = LADO_OBJETIVO): Dimensiones {
  const mayor = Math.max(ancho, alto);
  if (!(mayor > lado)) return { ancho, alto };
  const factor = lado / mayor;
  return { ancho: Math.max(1, Math.round(ancho * factor)), alto: Math.max(1, Math.round(alto * factor)) };
}

/** Siguiente calidad a probar si el resultado pesa más que el objetivo; `null` al agotar los escalones. */
export function siguienteCalidad(actual: number): number | null {
  const i = ESCALONES_CALIDAD.findIndex((q) => q === actual);
  return i >= 0 && i + 1 < ESCALONES_CALIDAD.length ? ESCALONES_CALIDAD[i + 1]! : null;
}
