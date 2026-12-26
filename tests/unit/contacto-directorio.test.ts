import { describe, expect, it } from "vitest";
import {
  ciudadDirectorio, columnasDirectorio, datosDirectorio, etiquetaOrigen, pedidosDirectorio,
} from "@/lib/contacto-directorio";
import { formatMoneyCents } from "@/lib/money";

describe("091 etiquetas de origen del directorio", () => {
  it("traduce cada red a su etiqueta en español", () => {
    expect(etiquetaOrigen("instagram")).toBe("Instagram");
    expect(etiquetaOrigen("facebook")).toBe("Facebook");
    expect(etiquetaOrigen("tiktok")).toBe("TikTok");
    expect(etiquetaOrigen("whatsapp")).toBe("WhatsApp");
    expect(etiquetaOrigen("otro")).toBe("Otro");
  });
  it("un origen ausente o desconocido no inventa etiqueta", () => {
    expect(etiquetaOrigen(null)).toBe("");
    expect(etiquetaOrigen(undefined)).toBe("");
    expect(etiquetaOrigen("")).toBe("");
    expect(etiquetaOrigen("myspace")).toBe("");
  });
});

describe("091 columnas del directorio (vacíos)", () => {
  it("la ciudad recorta espacios y vacía queda en blanco", () => {
    expect(ciudadDirectorio(" Guayaquil ")).toBe("Guayaquil");
    expect(ciudadDirectorio(null)).toBe("");
    expect(ciudadDirectorio(undefined)).toBe("");
    expect(ciudadDirectorio("   ")).toBe("");
  });
  it("los pedidos son 0 cuando no hay dato (nunca negativo ni NaN)", () => {
    expect(pedidosDirectorio(0)).toBe(0);
    expect(pedidosDirectorio(3)).toBe(3);
    expect(pedidosDirectorio(null)).toBe(0);
    expect(pedidosDirectorio(undefined)).toBe(0);
    expect(pedidosDirectorio(-1)).toBe(0);
  });
});

describe("091 resumen de una fila del directorio", () => {
  it("formatea los cuatro datos con teléfono", () => {
    expect(datosDirectorio({ phone: "5215512345678", ciudad: "Guayaquil", origin: "instagram", pedidos: 4 })).toEqual({
      telefono: "+5215512345678",
      ciudad: "Guayaquil",
      origen: "Instagram",
      pedidos: "4",
    });
  });
  it("sin teléfono, ciudad ni origen: huecos honestos, sin inventar", () => {
    expect(datosDirectorio({ phone: null, ciudad: null, origin: null, pedidos: 0 })).toEqual({
      telefono: "Sin teléfono",
      ciudad: "—",
      origen: "—",
      pedidos: "0",
    });
  });
  it("datos ausentes del DTO (contacto sin columnas calculadas) no rompen", () => {
    expect(datosDirectorio({ phone: null })).toEqual({
      telefono: "Sin teléfono",
      ciudad: "—",
      origen: "—",
      pedidos: "0",
    });
  });
});

describe("091 columnas visibles del directorio (omite los vacíos)", () => {
  it("teléfono y pedidos van siempre; ciudad y origen solo con dato", () => {
    expect(columnasDirectorio({ phone: null, ciudad: null, origin: null, pedidos: 0 }))
      .toEqual([
        { etiqueta: "Teléfono", valor: "Sin teléfono" },
        { etiqueta: "Pedidos", valor: "0" },
      ]);
  });
  it("con ciudad y origen se añaden en orden (teléfono, ciudad, origen, pedidos)", () => {
    expect(columnasDirectorio({ phone: "5215512345678", ciudad: "Guayaquil", origin: "instagram", pedidos: 4 }))
      .toEqual([
        { etiqueta: "Teléfono", valor: "+5215512345678" },
        { etiqueta: "Ciudad", valor: "Guayaquil" },
        { etiqueta: "Origen", valor: "Instagram" },
        { etiqueta: "Pedidos", valor: "4" },
      ]);
  });
  it("origen desconocido o ciudad en blanco no se pintan", () => {
    expect(columnasDirectorio({ phone: "521", ciudad: "  ", origin: "myspace", pedidos: 0 }))
      .toEqual([
        { etiqueta: "Teléfono", valor: "+521" },
        { etiqueta: "Pedidos", valor: "0" },
      ]);
  });
  it("el saldo aparece solo con saldo > 0 y moneda, formateado", () => {
    expect(columnasDirectorio({ phone: "521", pedidos: 1, saldoMinor: 7000, currency: "USD" }))
      .toEqual([
        { etiqueta: "Teléfono", valor: "+521" },
        { etiqueta: "Pedidos", valor: "1" },
        { etiqueta: "Saldo", valor: formatMoneyCents(7000, "USD") },
      ]);
  });
  it("sin saldo (0, null, sin moneda) no se pinta la columna Saldo", () => {
    expect(columnasDirectorio({ phone: "521", pedidos: 1, saldoMinor: 0, currency: "USD" }))
      .toEqual([
        { etiqueta: "Teléfono", valor: "+521" },
        { etiqueta: "Pedidos", valor: "1" },
      ]);
    expect(columnasDirectorio({ phone: "521", pedidos: 1, saldoMinor: 5000 }))
      .toEqual([
        { etiqueta: "Teléfono", valor: "+521" },
        { etiqueta: "Pedidos", valor: "1" },
      ]);
    expect(columnasDirectorio({ phone: "521", pedidos: 1, saldoMinor: undefined, currency: "USD" }))
      .toEqual([
        { etiqueta: "Teléfono", valor: "+521" },
        { etiqueta: "Pedidos", valor: "1" },
      ]);
  });
});
