import { describe, expect, it } from "vitest";
import { CLAVES_ICONO } from "@/lib/inventario-iconos";
import {
  esEmojiFamilia, esIconoFamiliaValido, etiquetaOpcionFamilia, normalizarIconoFamilia,
  tipoIconoFamilia,
} from "@/lib/familias-icono";

describe("096 — ícono de familia válido", () => {
  it("acepta todas las claves existentes de Categorías y ninguna se confunde con emoji", () => {
    for (const clave of CLAVES_ICONO) {
      expect(esIconoFamiliaValido(clave), clave).toBe(true);
      expect(esEmojiFamilia(clave), clave).toBe(false);
      expect(tipoIconoFamilia(clave)).toBe("icono");
    }
  });

  it("acepta emojis de un solo grapheme, con tonos, ZWJ, banderas y keycaps", () => {
    const validos = ["👍", "👍🏽", "❤️", "❤️‍🔥", "👨‍👩‍👧‍👦", "🏳️‍🌈", "🇲🇽", "1️⃣", "🧰"];
    for (const emoji of validos) {
      expect(esEmojiFamilia(emoji), emoji).toBe(true);
      expect(esIconoFamiliaValido(emoji), emoji).toBe(true);
      expect(tipoIconoFamilia(emoji), emoji).toBe("emoji");
    }
  });

  it("rechaza texto arbitrario, varias graphemes, HTML, URLs y controles", () => {
    const invalidos: unknown[] = [
      "", " ", "hola", "hammer extra", "no-existe", "Hammer", "<b>", "<svg onload=alert(1)>",
      "https://example.com/icono.png", "data:image/png;base64,AAAA", "javascript:alert(1)",
      "👍👍", "👍🏽👍", "😀abc", "a😀", "1", "#", "\u0000", "😀\n", " 😀", "😀 ", null, undefined, 42,
    ];
    for (const valor of invalidos) {
      expect(esEmojiFamilia(valor), String(valor)).toBe(false);
      expect(esIconoFamiliaValido(valor), String(valor)).toBe(false);
      expect(normalizarIconoFamilia(valor), String(valor)).toBeNull();
    }
  });

  it("un valor desconocido cae a fallback sin romper", () => {
    expect(tipoIconoFamilia("raro")).toBeNull();
    expect(tipoIconoFamilia(null)).toBeNull();
    expect(tipoIconoFamilia(undefined)).toBeNull();
    expect(normalizarIconoFamilia("hammer")).toBe("hammer");
    expect(normalizarIconoFamilia("👍")).toBe("👍");
  });

  it("la etiqueta de opción antepone solo emojis; un ícono de lista conserva el texto", () => {
    expect(etiquetaOpcionFamilia("👍", "Herramientas")).toBe("👍 Herramientas");
    expect(etiquetaOpcionFamilia("hammer", "Herramientas")).toBe("Herramientas");
    expect(etiquetaOpcionFamilia(null, "Herramientas")).toBe("Herramientas");
  });
});
