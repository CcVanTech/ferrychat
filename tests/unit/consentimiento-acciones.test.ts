import { describe, expect, it } from "vitest";
import { accionesDeConsentimiento } from "@/components/contacts/consentimiento-contacto";

describe("consentimiento promocional · acciones según estado", () => {
  it("en baja oculta «Registrar baja» y deja solo registrar consentimiento", () => {
    expect(accionesDeConsentimiento("baja")).toEqual(["otorgado"]);
  });

  it("sin registro u otorgado conservan las dos acciones", () => {
    expect(accionesDeConsentimiento("sin_registro")).toEqual(["otorgado", "retirado"]);
    expect(accionesDeConsentimiento("otorgado")).toEqual(["otorgado", "retirado"]);
  });

  it("mientras no hay lectura no ofrece acciones", () => {
    expect(accionesDeConsentimiento(null)).toEqual([]);
  });
});
