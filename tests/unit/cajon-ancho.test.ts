import { describe, expect, it } from "vitest";
import {
  CAJON_ANCHO_INICIAL, CAJON_ANCHO_MAX, CAJON_ANCHO_MIN,
  anchoAlArrastrar, desplazamientoDeCajon, guardarAnchoCajonEn, leerAnchoCajonEn,
  limitarAnchoCajon, moverCajonConTecla, parsearAnchoGuardado, rangoDeCajon,
} from "@/lib/cajon-ancho";

function memoria() {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
  };
}

describe("118 — límites del cajón ajustable", () => {
  it("entre 400 y 760, dejando al menos 480 px de contenido", () => {
    expect(CAJON_ANCHO_MIN).toBe(400);
    expect(CAJON_ANCHO_MAX).toBe(760);
    expect(CAJON_ANCHO_INICIAL).toBe(480);
    expect(rangoDeCajon(1440)).toEqual({ min: 400, max: 760 });
    expect(rangoDeCajon(1024)).toEqual({ min: 400, max: 520 });
    expect(rangoDeCajon(1264)).toEqual({ min: 400, max: 760 });
    expect(limitarAnchoCajon(900, 1440)).toBe(760);
    expect(limitarAnchoCajon(100, 1440)).toBe(400);
    expect(limitarAnchoCajon(760, 1024)).toBe(520);
    expect(limitarAnchoCajon(480, 1024)).toBe(480);
    expect(limitarAnchoCajon(Number.NaN, 1440)).toBe(480);
    expect(desplazamientoDeCajon(480)).toBe(504);
  });

  it("lee y guarda el ancho recordado; valores inválidos caen a 480", () => {
    const a = memoria();
    expect(leerAnchoCajonEn(a)).toBe(480);
    guardarAnchoCajonEn(a, 612.4);
    expect(a.datos.get("ferrychat.cajon.ancho")).toBe("612");
    expect(leerAnchoCajonEn(a)).toBe(612);
    expect(parsearAnchoGuardado("abc")).toBeNull();
    expect(parsearAnchoGuardado("-5")).toBeNull();
    expect(parsearAnchoGuardado("0")).toBeNull();
    expect(parsearAnchoGuardado("")).toBeNull();
    const roto = {
      getItem: () => { throw new Error("privado"); },
      setItem: () => { throw new Error("privado"); },
    };
    expect(leerAnchoCajonEn(roto)).toBe(480);
    expect(() => guardarAnchoCajonEn(roto, 500)).not.toThrow();
  });

  it("arrastre y teclado respetan los límites y los extremos", () => {
    expect(anchoAlArrastrar(480, -50, 1440)).toBe(530);
    expect(anchoAlArrastrar(480, 50, 1440)).toBe(430);
    expect(anchoAlArrastrar(480, -500, 1440)).toBe(760);
    expect(anchoAlArrastrar(480, 500, 1440)).toBe(400);
    expect(moverCajonConTecla(480, "ArrowLeft", 1440)).toBe(496);
    expect(moverCajonConTecla(480, "ArrowRight", 1440)).toBe(464);
    expect(moverCajonConTecla(760, "ArrowLeft", 1440)).toBe(760);
    expect(moverCajonConTecla(400, "ArrowRight", 1440)).toBe(400);
    expect(moverCajonConTecla(480, "Home", 1440)).toBe(400);
    expect(moverCajonConTecla(480, "End", 1440)).toBe(760);
    expect(moverCajonConTecla(480, "Home", 1024)).toBe(400);
    expect(moverCajonConTecla(480, "End", 1024)).toBe(520);
    expect(moverCajonConTecla(480, "Enter", 1440)).toBeNull();
  });
});
