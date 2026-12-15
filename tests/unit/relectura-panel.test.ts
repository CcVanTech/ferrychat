import { describe, expect, it } from "vitest";
import { decidirRelectura } from "@/lib/relectura-panel";

/** Simula lo que hace el efecto del panel: aplica la decisión y guarda la clave. */
function panel(refreshKeyInicial = 0) {
  let claveCargada: number | null = refreshKeyInicial; // la carga se pidió con esta clave
  let relecturas = 0;
  return {
    evaluar(notesLoaded: boolean, refreshKey: number) {
      const d = decidirRelectura({ notesLoaded, claveCargada, refreshKey });
      claveCargada = d.claveCargada;
      if (d.releer) relecturas++;
      return d.releer;
    },
    cambiarDeContacto(refreshKey: number) {
      claveCargada = refreshKey;
    },
    get relecturas() {
      return relecturas;
    },
    get claveCargada() {
      return claveCargada;
    },
  };
}

describe("relectura del panel de contacto", () => {
  it("carga inicial sin eventos: no relee", () => {
    const p = panel(0);
    expect(p.evaluar(false, 0)).toBe(false);
    expect(p.evaluar(true, 0)).toBe(false);
    expect(p.relecturas).toBe(0);
  });

  it("evento durante la carga: espera y relee al terminar, una vez", () => {
    const p = panel(0);
    expect(p.evaluar(false, 1)).toBe(false); // sigue cargando
    expect(p.claveCargada).toBe(0); // no se anota nada todavía
    expect(p.evaluar(true, 1)).toBe(true);
    expect(p.evaluar(true, 1)).toBe(false);
    expect(p.relecturas).toBe(1);
  });

  it("evento después de cargada: relee", () => {
    const p = panel(0);
    p.evaluar(true, 0);
    expect(p.evaluar(true, 1)).toBe(true);
    expect(p.claveCargada).toBe(1);
  });

  it("varios eventos seguidos: una relectura por clave nueva", () => {
    const p = panel(0);
    p.evaluar(true, 0);
    expect(p.evaluar(true, 1)).toBe(true);
    expect(p.evaluar(true, 2)).toBe(true);
    expect(p.evaluar(true, 2)).toBe(false);
    expect(p.evaluar(true, 3)).toBe(true);
    expect(p.relecturas).toBe(3);
  });

  it("cambio de contacto: la clave se reinicia y no relee lo ya fresco", () => {
    const p = panel(0);
    p.evaluar(true, 0);
    p.evaluar(true, 4); // eventos en el contacto anterior
    p.cambiarDeContacto(4); // la carga nueva se pide con la clave actual
    expect(p.evaluar(false, 4)).toBe(false);
    expect(p.evaluar(true, 4)).toBe(false);
    expect(p.evaluar(true, 5)).toBe(true);
  });

  it("notesLoaded=false: nunca relee ni anota la clave", () => {
    expect(decidirRelectura({ notesLoaded: false, claveCargada: 0, refreshKey: 9 })).toEqual({
      releer: false,
      claveCargada: 0,
    });
    expect(decidirRelectura({ notesLoaded: false, claveCargada: null, refreshKey: 0 })).toEqual({
      releer: false,
      claveCargada: null,
    });
  });
});
