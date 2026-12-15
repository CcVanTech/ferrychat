import { describe, expect, it } from "vitest";
import {
  ESCALONES_CALIDAD,
  LADO_OBJETIVO,
  MAX_BYTES_IMAGEN,
  MAX_LADO_IMAGEN,
  dimensionObjetivo,
  dimensionesDeImagen,
  limpiarMetadatos,
  siguienteCalidad,
  sniffImagen,
  urlDeImagenDeArticulo,
} from "@/lib/inventario-imagen";
import { motivoDeRechazoDeOrigen } from "@/lib/inventario-imagen-cliente";

/* Fixtures construidos en el test: el repo no lleva binarios. */
const enc = (s: string) => new TextEncoder().encode(s);
const cat = (...p: (Uint8Array | number[])[]) => {
  const partes = p.map((x) => (x instanceof Uint8Array ? x : Uint8Array.from(x)));
  const out = new Uint8Array(partes.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of partes) { out.set(x, o); o += x.length; }
  return out;
};
const texto = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join("");
const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

const seg = (marcador: number, cuerpo: Uint8Array) => cat([0xff, marcador], u16(cuerpo.length + 2), cuerpo);

function jpegMinimo(ancho = 3, alto = 2): Uint8Array {
  return cat(
    [0xff, 0xd8],
    seg(0xe0, enc("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")),
    seg(0xe1, cat(enc("Exif\0\0"), enc("GPSLatitude 19.4326 GPSLongitude -99.1332"))),
    seg(0xed, enc("Photoshop 3.0 IPTC")),
    seg(0xfe, enc("comentario secreto")),
    seg(0xdb, cat([0], new Uint8Array(64).fill(1))),
    seg(0xc0, cat([8], u16(alto), u16(ancho), [1, 1, 0x11, 0])),
    seg(0xda, cat([1, 1, 0, 0, 63, 0])),
    [0x12, 0x34, 0x56],
    [0xff, 0xd9]
  );
}

function chunkPng(tipo: string, datos: Uint8Array): Uint8Array {
  return cat(u32(datos.length), enc(tipo), datos, [0, 0, 0, 0]);
}
function pngMinimo(ancho = 4, alto = 3): Uint8Array {
  return cat(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunkPng("IHDR", cat(u32(ancho), u32(alto), [8, 2, 0, 0, 0])),
    chunkPng("gAMA", cat(u32(45455))),
    chunkPng("tEXt", enc("Comment\0GPS 19.43,-99.13")),
    chunkPng("tIME", new Uint8Array(7)),
    chunkPng("IDAT", new Uint8Array([1, 2, 3, 4])),
    chunkPng("IEND", new Uint8Array(0))
  );
}

function chunkWebp(tipo: string, datos: Uint8Array): Uint8Array {
  return cat(enc(tipo), u32le(datos.length), datos, datos.length % 2 ? [0] : []);
}
function riff(...chunks: Uint8Array[]): Uint8Array {
  const cuerpo = cat(...chunks);
  return cat(enc("RIFF"), u32le(cuerpo.length + 4), enc("WEBP"), cuerpo);
}
function webpMinimo(ancho = 5, alto = 4): Uint8Array {
  const w = ancho - 1, h = alto - 1;
  return riff(
    chunkWebp("VP8X", cat([0x08], [0, 0, 0], [w & 255, (w >> 8) & 255, (w >> 16) & 255], [h & 255, (h >> 8) & 255, (h >> 16) & 255])),
    chunkWebp("VP8L", cat([0x2f], u32le((w & 0x3fff) | ((h & 0x3fff) << 14)), [1, 2, 3])),
    chunkWebp("EXIF", enc("Exif\0\0GPS 19.43,-99.13")),
    chunkWebp("XMP ", enc("<x:xmpmeta>GPS</x:xmpmeta>"))
  );
}

describe("081 — sniffImagen (magic bytes)", () => {
  it("reconoce JPEG, PNG y WebP", () => {
    expect(sniffImagen(jpegMinimo())).toBe("jpeg");
    expect(sniffImagen(pngMinimo())).toBe("png");
    expect(sniffImagen(webpMinimo())).toBe("webp");
  });
  it("rechaza SVG, GIF, HTML y vacío aunque el nombre diga .jpg", () => {
    expect(sniffImagen(enc("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBe("unsupported");
    expect(sniffImagen(enc("GIF89a....."))).toBe("unsupported");
    expect(sniffImagen(enc("<html><script>alert(1)</script></html>"))).toBe("unsupported");
    expect(sniffImagen(new Uint8Array(0))).toBe("unsupported");
    expect(sniffImagen(cat(enc("RIFF"), u32le(8), enc("WAVE")))).toBe("unsupported");
  });
});

describe("081 — dimensionesDeImagen", () => {
  it("lee JPEG (SOFn), PNG (IHDR) y WebP (VP8X)", () => {
    expect(dimensionesDeImagen(jpegMinimo(300, 200), "jpeg")).toEqual({ ancho: 300, alto: 200 });
    expect(dimensionesDeImagen(pngMinimo(640, 480), "png")).toEqual({ ancho: 640, alto: 480 });
    expect(dimensionesDeImagen(webpMinimo(5, 4), "webp")).toEqual({ ancho: 5, alto: 4 });
  });
  it("lee WebP VP8L y VP8 sin VP8X", () => {
    const w = 99, h = 49;
    const l = riff(chunkWebp("VP8L", cat([0x2f], u32le(w | (h << 14)), [0])));
    expect(dimensionesDeImagen(l, "webp")).toEqual({ ancho: 100, alto: 50 });
    const v = riff(chunkWebp("VP8 ", cat([0, 0, 0], [0x9d, 0x01, 0x2a], [64, 1], [32, 0], [0, 0])));
    expect(dimensionesDeImagen(v, "webp")).toEqual({ ancho: 320, alto: 32 });
  });
  it("un archivo truncado devuelve null y nunca lanza", () => {
    for (const [bytes, tipo] of [[jpegMinimo(), "jpeg"], [pngMinimo(), "png"], [webpMinimo(), "webp"]] as const) {
      for (const corte of [0, 1, 5, 10, 14, 20, Math.floor(bytes.length / 2)]) {
        expect(() => dimensionesDeImagen(bytes.subarray(0, corte), tipo)).not.toThrow();
        expect(() => limpiarMetadatos(bytes.subarray(0, corte), tipo)).not.toThrow();
      }
    }
    expect(dimensionesDeImagen(jpegMinimo().subarray(0, 10), "jpeg")).toBeNull();
    expect(dimensionesDeImagen(pngMinimo().subarray(0, 15), "png")).toBeNull();
    expect(dimensionesDeImagen(webpMinimo().subarray(0, 20), "webp")).toBeNull();
  });
});

describe("081 — limpiarMetadatos (sin recodificar)", () => {
  it("JPEG: fuera Exif/GPS, IPTC y comentario; conserva JFIF, tablas, SOF y datos", () => {
    const original = jpegMinimo(7, 5);
    expect(texto(original)).toContain("Exif");
    expect(texto(original)).toContain("GPS");
    const limpio = limpiarMetadatos(original, "jpeg")!;
    const t = texto(limpio);
    expect(t).not.toContain("Exif");
    expect(t).not.toContain("GPS");
    expect(t).not.toContain("Photoshop");
    expect(t).not.toContain("comentario");
    expect(t).toContain("JFIF");
    expect(sniffImagen(limpio)).toBe("jpeg");
    expect(dimensionesDeImagen(limpio, "jpeg")).toEqual({ ancho: 7, alto: 5 });
    // Los datos comprimidos y el EOI siguen intactos.
    expect(Array.from(limpio.subarray(limpio.length - 5))).toEqual([0x12, 0x34, 0x56, 0xff, 0xd9]);
  });
  it("PNG: fuera tEXt y tIME; conserva IHDR, gAMA, IDAT e IEND", () => {
    const original = pngMinimo(9, 8);
    expect(texto(original)).toContain("tEXt");
    const limpio = limpiarMetadatos(original, "png")!;
    const t = texto(limpio);
    expect(t).not.toContain("tEXt");
    expect(t).not.toContain("GPS");
    expect(t).not.toContain("tIME");
    for (const c of ["IHDR", "gAMA", "IDAT", "IEND"]) expect(t).toContain(c);
    expect(sniffImagen(limpio)).toBe("png");
    expect(dimensionesDeImagen(limpio, "png")).toEqual({ ancho: 9, alto: 8 });
  });
  it("WebP: fuera EXIF y XMP, flags de VP8X apagados y tamaño RIFF recalculado", () => {
    const original = webpMinimo(6, 3);
    expect(texto(original)).toContain("EXIF");
    const limpio = limpiarMetadatos(original, "webp")!;
    const t = texto(limpio);
    expect(t).not.toContain("EXIF");
    expect(t).not.toContain("XMP ");
    expect(t).not.toContain("GPS");
    expect(sniffImagen(limpio)).toBe("webp");
    expect(dimensionesDeImagen(limpio, "webp")).toEqual({ ancho: 6, alto: 3 });
    const dv = new DataView(limpio.buffer, limpio.byteOffset, limpio.byteLength);
    expect(dv.getUint32(4, true)).toBe(limpio.length - 8);
    expect(limpio[20]! & 0x0c).toBe(0); // flags EXIF/XMP del VP8X
  });
  it("un archivo corrupto devuelve null", () => {
    expect(limpiarMetadatos(jpegMinimo().subarray(0, 30), "jpeg")).toBeNull();
    expect(limpiarMetadatos(pngMinimo().subarray(0, 40), "png")).toBeNull();
    expect(limpiarMetadatos(webpMinimo().subarray(0, 30), "webp")).toBeNull();
  });
});

describe("081 — constantes y cálculo de la reducción (sin canvas)", () => {
  it("topes del contrato", () => {
    expect(MAX_BYTES_IMAGEN).toBe(1_000_000);
    expect(MAX_LADO_IMAGEN).toBe(2048);
    expect(LADO_OBJETIVO).toBe(640);
  });
  it("lado largo ≤ 640 con la misma proporción; nunca amplía", () => {
    expect(dimensionObjetivo(4000, 3000)).toEqual({ ancho: 640, alto: 480 });
    expect(dimensionObjetivo(3000, 4000)).toEqual({ ancho: 480, alto: 640 });
    expect(dimensionObjetivo(300, 200)).toEqual({ ancho: 300, alto: 200 });
    expect(dimensionObjetivo(640, 640)).toEqual({ ancho: 640, alto: 640 });
    expect(dimensionObjetivo(10000, 1)).toEqual({ ancho: 640, alto: 1 });
  });
  it("escalones de calidad: 0.82 → … → 0.6 y luego null", () => {
    expect(ESCALONES_CALIDAD[0]).toBe(0.82);
    expect(ESCALONES_CALIDAD.at(-1)).toBe(0.6);
    let q: number | null = ESCALONES_CALIDAD[0];
    const vistos: number[] = [];
    while (q !== null) { vistos.push(q); q = siguienteCalidad(q); }
    expect(vistos).toEqual([...ESCALONES_CALIDAD]);
    expect(siguienteCalidad(0.5)).toBeNull();
  });
  it("rechaza lo que no es imagen o pesa más de 12 MB de origen", () => {
    expect(motivoDeRechazoDeOrigen({ type: "application/pdf", size: 10 })).toMatch(/no es una imagen/);
    expect(motivoDeRechazoDeOrigen({ type: "image/jpeg", size: 13 * 1024 * 1024 })).toMatch(/12 MB/);
    expect(motivoDeRechazoDeOrigen({ type: "image/jpeg", size: 4 * 1024 * 1024 })).toBeNull();
  });
  it("urlDeImagenDeArticulo", () => {
    expect(urlDeImagenDeArticulo(null)).toBeNull();
    expect(urlDeImagenDeArticulo("ma_1")).toBe("/api/media/ma_1");
  });
});
