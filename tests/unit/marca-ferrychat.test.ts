import { describe, expect, it } from "vitest";
import {
  BRAND_MARK_TAIL,
  FERRYCHAT_MARK_HULL,
  FERRYCHAT_MARK_TAIL,
  ferryChatMarkSvg,
  marcaDelProducto,
} from "@/lib/brand";
import { generatedFaviconSvg } from "@/lib/favicon";
import { DEFAULT_BRANDING } from "@/lib/branding";

/**
 * El logo 5T-3 es la marca de FerryChat (el nombre por defecto). Solo el
 * nombre decide qué dibujo sale; un logo subido lo gana siempre, y el resto
 * de nombres siguen con su inicial.
 */

describe("marcaDelProducto: el nombre decide el dibujo", () => {
  it("FerryChat, en cualquier mayúscula y con espacios alrededor → la 5T-3", () => {
    expect(marcaDelProducto("FerryChat")).toBe("ferrychat");
    expect(marcaDelProducto("ferrychat")).toBe("ferrychat");
    expect(marcaDelProducto("  FERRYCHAT ")).toBe("ferrychat");
  });

  it("la marca Vocero, sin distinguir mayúsculas → la «v»", () => {
    expect(marcaDelProducto("Vocero")).toBe("vocero");
    expect(marcaDelProducto("vocero")).toBe("vocero");
  });

  it("cualquier otro nombre → null (se pinta la inicial)", () => {
    expect(marcaDelProducto("Ferretería El Martillo")).toBeNull();
    expect(marcaDelProducto("Ferry")).toBeNull();
    expect(marcaDelProducto("")).toBeNull();
  });
});

describe("ferryChatMarkSvg: el dibujo 5T-3", () => {
  const svg = ferryChatMarkSvg("currentColor");

  it("cabe en un viewBox de 64 × 64", () => {
    expect(svg).toContain('viewBox="0 0 64 64"');
  });

  it("se pinta con currentColor (hereda el acento white-label)", () => {
    expect(svg).toContain("currentColor");
  });

  it("trae el casco, la colita y el triángulo de la 5T-3", () => {
    expect(svg).toContain(`d="${FERRYCHAT_MARK_HULL}"`);
    expect(svg).toContain(`d="${FERRYCHAT_MARK_TAIL}"`);
    expect(svg).toContain('points="32,5.5 24,17.5 40,17.5"');
  });

  it("no lleva el remate cian de la «v»", () => {
    expect(svg).not.toContain(BRAND_MARK_TAIL);
  });
});

describe("generatedFaviconSvg: la pestaña de FerryChat", () => {
  it("FerryChat dibuja la marca, no la inicial «F»", () => {
    const svg = generatedFaviconSvg(DEFAULT_BRANDING);
    expect(svg).toContain(FERRYCHAT_MARK_TAIL);
    expect(svg).not.toContain("<text");
  });

  it("otro nombre sigue con su inicial", () => {
    const svg = generatedFaviconSvg({ ...DEFAULT_BRANDING, name: "Ferretería" });
    expect(svg).toContain("<text");
    expect(svg).toContain(">F<");
    expect(svg).not.toContain(FERRYCHAT_MARK_TAIL);
  });
});
