import { describe, expect, it } from "vitest";
import { CLASES_PALETA, PALETAS_MONOGRAMA, SIMBOLO_NEUTRO, hashNombre, inicialesDe, paletaDe } from "@/lib/monograma";

describe("monograma — iniciales", () => {
  it("dos palabras: la inicial de cada una, en mayúsculas", () => {
    expect(inicialesDe("cable thhn 12")).toBe("CT");
    expect(inicialesDe("Cinta de aislar")).toBe("CD");
  });
  it("una palabra: sus dos primeras letras", () => {
    expect(inicialesDe("Martillo")).toBe("MA");
    expect(inicialesDe("x")).toBe("X");
  });
  it("conserva los acentos y la eñe", () => {
    expect(inicialesDe("Álvaro Pérez")).toBe("ÁP");
    expect(inicialesDe("ñandú")).toBe("ÑA");
  });
  it("espacios sobrantes y signos sueltos no cuentan", () => {
    expect(inicialesDe("   Tornillo   hexagonal  ")).toBe("TH");
    expect(inicialesDe("- & Tuerca")).toBe("TU");
  });
  it("vacío o sin letras: «#»", () => {
    expect(inicialesDe("")).toBe("#");
    expect(inicialesDe("   ")).toBe("#");
    expect(inicialesDe("— · —")).toBe("#");
  });
  it("emojis: no se parten ni se usan como inicial", () => {
    expect(inicialesDe("🔥")).toBe("#");
    expect(inicialesDe("🔥 Pintura roja")).toBe("PR");
    expect(inicialesDe("Pintura 🔥")).toBe("PI");
    // Nunca devuelve media pareja subrogada (encodeURIComponent lanza con una suelta).
    for (const n of ["🔥🔥", "A🔥", "👩‍🔧 Técnica"]) expect(() => encodeURIComponent(inicialesDe(n))).not.toThrow();
  });
  it("los números no son inicial: solo letras", () => {
    expect(inicialesDe("3M Cinta")).toBe("CI");
    expect(inicialesDe("Clavo 3 pulgadas (kg)")).toBe("CP");
    expect(inicialesDe("Cemento gris 50 kg")).toBe("CG");
    expect(inicialesDe("Cable calibre 12 THW (rollo 100 m)")).toBe("CC");
    expect(inicialesDe("Ñandú azul")).toBe("ÑA");
  });
  it("sin ninguna letra: símbolo neutro", () => {
    expect(inicialesDe("1234")).toBe(SIMBOLO_NEUTRO);
    expect(inicialesDe("🙂")).toBe(SIMBOLO_NEUTRO);
    expect(inicialesDe("")).toBe(SIMBOLO_NEUTRO);
    expect(inicialesDe("  \t ")).toBe(SIMBOLO_NEUTRO);
  });
});

describe("monograma — paleta", () => {
  it("el mismo nombre da siempre la misma paleta y hash", () => {
    expect(paletaDe("Martillo")).toBe(paletaDe("Martillo"));
    expect(hashNombre("Martillo")).toBe(hashNombre("Martillo"));
  });
  it("mayúsculas, acentos y espacios no cambian el color", () => {
    expect(paletaDe("  ÁRBOL   de levas ")).toBe(paletaDe("arbol de levas"));
  });
  it("siempre es una de las paletas definidas, también con vacío y emojis", () => {
    for (const n of ["", "   ", "🔥", "Cable", "ñandú", "x".repeat(500)]) {
      expect(PALETAS_MONOGRAMA).toContain(paletaDe(n));
      expect(CLASES_PALETA[paletaDe(n)]).toBeTruthy();
    }
  });
  it("reparte nombres distintos entre varias paletas", () => {
    const usadas = new Set(
      ["Cable", "Martillo", "Pintura", "Brocha", "Tuerca", "Tornillo", "Clavo", "Lija", "Cinta", "Guante", "Pala", "Taladro"].map(paletaDe)
    );
    expect(usadas.size).toBeGreaterThanOrEqual(4);
  });
  it("las paletas usan solo tokens del tema (sin hex ni blanco literal)", () => {
    for (const clases of Object.values(CLASES_PALETA)) expect(clases).not.toMatch(/#|text-white|bg-white/);
  });
});
