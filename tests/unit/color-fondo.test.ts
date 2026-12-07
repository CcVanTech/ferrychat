import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  COLOR_LIBRE_SUGERIDO, TONOS_SOBRE_COLOR, contraste, esFondoHex, estiloDeFondoLibre, luminancia, normalizarHex, tonoSobreColor,
} from "@/lib/color-fondo";
import { fondoLibre, clasesFondoFoto, paletaDeFondo } from "@/lib/inventario-apariencia";
import { paletaDe } from "@/lib/monograma";
import { vistaPrevia } from "@/lib/vista-previa-articulo";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { ConfirmarDescartarDialog } from "@/components/inventory/confirmar-descartar-dialog";
import { DialogoModal } from "@/components/ui/dialogo-modal";

// El portal necesita `document`: se sustituye por el contenido para validar el marcado en servidor.
vi.mock("react-dom", async (original) => ({ ...(await original<typeof import("react-dom")>()), createPortal: (hijos: unknown) => hijos }));

describe("color libre — formato", () => {
  it("normaliza lo que escribe la persona a #rrggbb en minúsculas", () => {
    expect(normalizarHex("#A1B2C3")).toBe("#a1b2c3");
    expect(normalizarHex("a1b2c3")).toBe("#a1b2c3");
    expect(normalizarHex("  #abc ")).toBe("#aabbcc");
    expect(normalizarHex("#abcd")).toBeNull();
    expect(normalizarHex("#ggg")).toBeNull();
    expect(normalizarHex("")).toBeNull();
    expect(normalizarHex("rojo")).toBeNull();
  });

  it("solo es válido el valor guardado exacto ^#[0-9a-f]{6}$", () => {
    expect(esFondoHex("#a1b2c3")).toBe(true);
    expect(esFondoHex("#A1B2C3")).toBe(false);
    expect(esFondoHex("#abc")).toBe(false);
    expect(esFondoHex("a1b2c3")).toBe(false);
    expect(esFondoHex(null)).toBe(false);
    expect(esFondoHex(COLOR_LIBRE_SUGERIDO)).toBe(true);
  });
});

describe("color libre — texto legible por contraste WCAG", () => {
  it("luminancia y contraste de referencia", () => {
    expect(luminancia("#000000")).toBe(0);
    expect(luminancia("#ffffff")).toBeCloseTo(1, 5);
    expect(contraste("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });

  it("claro sobre oscuro y oscuro sobre claro", () => {
    expect(tonoSobreColor("#101820").tono).toBe("claro");
    expect(tonoSobreColor("#fff3b0").tono).toBe("oscuro");
    expect(tonoSobreColor("#000000").tono).toBe("claro");
    expect(tonoSobreColor("#ffffff").tono).toBe("oscuro");
  });

  it("nunca baja de 4.5:1, en una malla de colores incluidos los grises medios (el peor caso)", () => {
    let peor = 99;
    for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255; g += 15) for (let b = 0; b <= 255; b += 15) {
      const hex = `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
      const t = tonoSobreColor(hex);
      const fijo = TONOS_SOBRE_COLOR[t.tono].hex;
      expect(contraste(hex, fijo)).toBeCloseTo(t.razon, 8);
      peor = Math.min(peor, t.razon);
      expect(t.razon).toBeGreaterThanOrEqual(4.5);
    }
    for (let v = 0; v <= 255; v++) {
      const h = v.toString(16).padStart(2, "0");
      expect(tonoSobreColor(`#${h}${h}${h}`).razon).toBeGreaterThanOrEqual(4.5);
    }
    expect(peor).toBeGreaterThanOrEqual(4.5);
  });

  it("los tonos son los tokens reales de globals.css (blanco y negro puros, ≥ 4.5:1 sobre cualquier color)", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(new RegExp(`--on-color-claro:\\s*${TONOS_SOBRE_COLOR.claro.hex};`));
    expect(css).toMatch(new RegExp(`--on-color-oscuro:\\s*${TONOS_SOBRE_COLOR.oscuro.hex};`));
    expect(TONOS_SOBRE_COLOR.claro.variable).toBe("var(--on-color-claro)");
    expect(TONOS_SOBRE_COLOR.oscuro.variable).toBe("var(--on-color-oscuro)");
  });

  it("el estilo en línea trae el color de la persona y el texto legible como token", () => {
    expect(estiloDeFondoLibre("#101820")).toEqual({ backgroundColor: "#101820", color: "var(--on-color-claro)" });
    expect(estiloDeFondoLibre("#fff3b0")).toEqual({ backgroundColor: "#fff3b0", color: "var(--on-color-oscuro)" });
  });
});

describe("color libre — vista previa", () => {
  it("la cadena lleva el color libre y mantiene la paleta estable de reserva", () => {
    expect(vistaPrevia({ nombre: "X", fondo: "#336699" })).toMatchObject({ tipo: "monograma", libre: "#336699", paleta: paletaDe("X") });
    expect(vistaPrevia({ nombre: "X", iconoArticulo: "plane", fondo: "#336699" })).toMatchObject({ tipo: "icono", libre: "#336699" });
    expect(vistaPrevia({ nombre: "X", iconoArticulo: "plane", fondo: "success" })).toMatchObject({ libre: null, paleta: "success" });
    expect(vistaPrevia({ nombre: "X", imagenUrl: "/api/media/m", fondo: "#336699" })).toMatchObject({ tipo: "foto", fondo: "#336699" });
    expect(paletaDeFondo("#336699", "X")).toBe(paletaDe("X"));
    expect(fondoLibre("#336699")).toBe("#336699");
    expect(fondoLibre("info")).toBeNull();
    expect(clasesFondoFoto("#336699")).toBe("border-border");
  });

  const html = (props: Record<string, unknown>) =>
    renderToStaticMarkup(createElement(MiniaturaArticulo, { nombre: "Martillo", tamano: "xs", ...props } as never));

  it("foto, ícono y monograma pintan el color libre en línea (con texto legible)", () => {
    const foto = html({ imagenUrl: "/api/media/m1", apariencia: { imageFit: "contain", imageBg: "#336699" } });
    expect(foto).toContain("background-color:#336699");
    expect(foto).toContain("object-contain");
    const icono = html({ apariencia: { icon: "plane", imageBg: "#fff3b0" } });
    expect(icono).toContain("background-color:#fff3b0");
    expect(icono).toContain("color:var(--on-color-oscuro)");
    const mono = html({ apariencia: { imageBg: "#101820" } });
    expect(mono).toContain("color:var(--on-color-claro)");
    expect(html({ apariencia: { imageBg: "info" } })).not.toContain("style=");
  });

  it("la foto llena el recuadro: el fondo va en el contenedor y la imagen es block de 100 %", () => {
    const foto = html({ imagenUrl: "/api/media/m1", apariencia: { imageBg: "#336699" } });
    expect(foto).toMatch(/<span[^>]*style="background-color:#336699"/);
    expect(foto).toContain("block h-full w-full");
  });
});

describe("diálogos modales — marcado accesible", () => {
  beforeAll(() => { vi.stubGlobal("document", { body: {} }); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it("«Hay cambios sin guardar» es un alertdialog modal con título y las dos opciones", () => {
    const h = renderToStaticMarkup(createElement(ConfirmarDescartarDialog, { onSeguir: () => {}, onDescartar: () => {} }));
    expect(h).toContain('role="alertdialog"');
    expect(h).toContain('aria-modal="true"');
    expect(h).toMatch(/aria-labelledby="[^"]+"/);
    expect(h).toContain("Hay cambios sin guardar");
    expect(h).toContain("Seguir editando");
    expect(h).toContain("Descartar cambios");
  });

  it("DialogoModal usa role dialog por defecto y nombre accesible por etiqueta", () => {
    const h = renderToStaticMarkup(createElement(DialogoModal, { etiqueta: "Imagen", onCerrar: () => {} } as never, "x"));
    expect(h).toContain('role="dialog"');
    expect(h).toContain('aria-label="Imagen"');
  });
});
