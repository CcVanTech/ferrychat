import { describe, expect, it } from "vitest";
import {
  CLAVES_TONO,
  TONOS_ETAPA,
  esTonoEtapa,
  nombreDeTono,
  tonoDeEtapa,
  type TonoEtapa,
} from "@/lib/pipeline-colores";

describe("color de columna derivado del tipo y la posición", () => {
  it("ganada es siempre verde, sin importar la posición", () => {
    for (const p of [0, 1, 2, 5]) {
      expect(tonoDeEtapa({ kind: "won" }, p)).toBe("success");
    }
  });

  it("perdida es siempre rojo, sin importar la posición", () => {
    for (const p of [0, 1, 2, 5]) {
      expect(tonoDeEtapa({ kind: "lost" }, p)).toBe("danger");
    }
  });

  it("las etapas abiertas alternan tono por posición", () => {
    expect(tonoDeEtapa({ kind: "open" }, 0)).toBe("brand");
    expect(tonoDeEtapa({ kind: "open" }, 1)).toBe("warning");
    expect(tonoDeEtapa({ kind: "open" }, 2)).toBe("brand");
    expect(tonoDeEtapa({ kind: "open" }, 3)).toBe("warning");
  });

  it("dos etapas abiertas contiguas nunca comparten tono", () => {
    for (const p of [0, 1, 2, 3, 4, 5, 6]) {
      expect(tonoDeEtapa({ kind: "open" }, p)).not.toBe(tonoDeEtapa({ kind: "open" }, p + 1));
    }
  });

  it("el desenlace jamás repite el tono de una etapa abierta", () => {
    // Verde y rojo están reservados para ganada/perdida: el ciclo de abiertas
    // no los usa, así el dueño no confunde un desenlace con una columna activa.
    const abiertas = new Set([0, 1, 2, 3, 4].map((p) => tonoDeEtapa({ kind: "open" }, p)));
    expect(abiertas.has("success")).toBe(false);
    expect(abiertas.has("danger")).toBe(false);
  });
});

describe("138 — color propio guardado en la etapa", () => {
  it("un color explícito válido gana sobre la derivación", () => {
    const tonos: TonoEtapa[] = ["neutral", "brand", "warning", "success", "danger"];
    for (const color of tonos) {
      expect(tonoDeEtapa({ kind: "open", color }, 0)).toBe(color);
      expect(tonoDeEtapa({ kind: "won", color }, 0)).toBe(color);
      expect(tonoDeEtapa({ kind: "lost", color }, 1)).toBe(color);
    }
  });

  it("neutral es un tono admitido", () => {
    expect(CLAVES_TONO).toContain("neutral");
    expect(esTonoEtapa("neutral")).toBe(true);
    expect(TONOS_ETAPA.map((t) => t.id)).toEqual([...CLAVES_TONO]);
    expect(nombreDeTono("neutral")).toBe("Neutro");
  });

  it("sin color (null, ausente o un valor inválido) se deriva como hoy", () => {
    expect(tonoDeEtapa({ kind: "open", color: null }, 0)).toBe("brand");
    expect(tonoDeEtapa({ kind: "open", color: null }, 1)).toBe("warning");
    expect(tonoDeEtapa({ kind: "open", color: undefined }, 2)).toBe("brand");
    expect(tonoDeEtapa({ kind: "won" }, 3)).toBe("success");
    expect(tonoDeEtapa({ kind: "lost" }, 4)).toBe("danger");
    expect(
      tonoDeEtapa({ kind: "open", color: "morado" as TonoEtapa }, 0)
    ).toBe("brand");
  });

  it("esTonoEtapa rechaza texto arbitrario y valores no textuales", () => {
    expect(esTonoEtapa("morado")).toBe(false);
    expect(esTonoEtapa("")).toBe(false);
    expect(esTonoEtapa(null)).toBe(false);
    expect(esTonoEtapa(3)).toBe(false);
  });
});
