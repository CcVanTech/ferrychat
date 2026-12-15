import { describe, expect, it } from "vitest";
import {
  BENEFICIOS_ACCESO,
  SUBTITULO_ACCESO,
  titularDeAcceso,
} from "@/lib/auth/copy-acceso";

/**
 * La columna de marca de la entrada es white-label: su texto no nombra el
 * producto. El nombre sale de la organización.
 * La única excepción es la marca Vocero, que conserva su titular de landing.
 */

const TODO_EL_COPY = [
  SUBTITULO_ACCESO,
  ...BENEFICIOS_ACCESO.flatMap((b) => [b.titulo, b.texto]),
];

describe("copy de la columna de marca: neutro, sin nombrar el producto", () => {
  it("ni el subtítulo ni los beneficios dicen FerryChat ni la marca Vocero", () => {
    for (const texto of TODO_EL_COPY) {
      expect(texto.toLowerCase()).not.toContain("ferrychat");
      expect(texto.toLowerCase()).not.toContain("vocero");
    }
  });

  it("hay exactamente tres beneficios, cada uno con su clave de icono", () => {
    expect(BENEFICIOS_ACCESO.map((b) => b.icono)).toEqual(["bandeja", "pipeline", "agente"]);
  });
});

describe("titularDeAcceso", () => {
  it("una instancia que no es la marca de origen recibe el titular neutro", () => {
    expect(titularDeAcceso(false)).toEqual({
      base: "Tu WhatsApp, ordenado ",
      acento: "con tu agente al lado.",
    });
  });

  it("la marca de origen conserva el titular de su landing", () => {
    expect(titularDeAcceso(true)).toEqual({ base: "El CRM ", acento: "que es tuyo." });
  });
});
