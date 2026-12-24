import { describe, expect, it } from "vitest";
import {
  CAJON_ANCHO_INICIAL, CAJON_ANCHO_MAX, CAJON_ANCHO_MIN,
  anchoAlArrastrar, anchoEfectivoDeCajon, anchoEfectivoDeCajonEn, desplazamientoDeCajon,
  guardarAnchoCajonEn, leerAnchoCajonEn, limitarAnchoCajon, moverCajonConTecla,
  parsearAnchoGuardado, rangoDeCajon,
  anchoAlArrastrarApretado, anchoEfectivoDeCajonApretado, limitarAnchoCajonApretado,
  moverCajonConTeclaApretado, rangoDeAnchoCajon,
} from "@/lib/cajon-ancho";

function memoria() {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
  };
}

describe("119 — límites del cajón ajustable", () => {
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

  it("el recorte por ventana es solo efectivo: no pisa el 700 guardado y se restaura a 1440", () => {
    const a = memoria();
    guardarAnchoCajonEn(a, 700);
    expect(anchoEfectivoDeCajonEn(a, 900)).toBe(400);
    expect(leerAnchoCajonEn(a)).toBe(700);
    expect(a.datos.get("ferrychat.cajon.ancho")).toBe("700");
    expect(anchoEfectivoDeCajonEn(a, 1440)).toBe(700);
    // Sin valor guardado, 447 no escribe nada; a 1440 abre a 480.
    const vacio = memoria();
    expect(anchoEfectivoDeCajonEn(vacio, 447)).toBe(400);
    expect(vacio.datos.size).toBe(0);
    expect(anchoEfectivoDeCajonEn(vacio, 1440)).toBe(CAJON_ANCHO_INICIAL);
    // Inválido se ignora sin reescribir; fuera de 400–760 se limita al leer.
    expect(anchoEfectivoDeCajon("abc", 1440)).toBe(480);
    const raro = memoria();
    raro.datos.set("ferrychat.cajon.ancho", "abc");
    expect(anchoEfectivoDeCajonEn(raro, 1440)).toBe(480);
    expect(raro.datos.get("ferrychat.cajon.ancho")).toBe("abc");
    expect(anchoEfectivoDeCajon("900", 1440)).toBe(760);
    expect(anchoEfectivoDeCajon("300", 1440)).toBe(400);
  });

  it("escritorio: límites con el ancho REAL de la fila y cesión hasta 360", () => {
    expect(rangoDeAnchoCajon(1328, 12)).toEqual({ min: 400, max: 760 });
    expect(rangoDeAnchoCajon(912, 12)).toEqual({ min: 400, max: 420 });
    expect(rangoDeAnchoCajon(716, 12)).toEqual({ min: 360, max: 360 });
    expect(limitarAnchoCajonApretado(480, 912, 12)).toBe(420);
    expect(limitarAnchoCajonApretado(560, 912, 12)).toBe(420);
    expect(limitarAnchoCajonApretado(300, 912, 12)).toBe(400);
    expect(limitarAnchoCajonApretado(480, 716, 12)).toBe(360);
    expect(anchoEfectivoDeCajonApretado("700", 912, 12)).toBe(420);
    expect(anchoEfectivoDeCajonApretado(null, 912, 12)).toBe(420);
    expect(moverCajonConTeclaApretado(420, "End", 912, 12)).toBe(420);
    expect(moverCajonConTeclaApretado(420, "Home", 912, 12)).toBe(400);
    expect(anchoAlArrastrarApretado(420, -200, 912, 12)).toBe(420);
    expect(anchoAlArrastrarApretado(420, 20, 912, 12)).toBe(400);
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
