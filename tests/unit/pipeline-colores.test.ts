import { describe, expect, it } from "vitest";
import { tonoDeEtapa } from "@/lib/pipeline-colores";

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
