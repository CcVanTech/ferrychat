import { describe, expect, it } from "vitest";
import { consentimientoVigente, type EstadoEventoConsentimiento } from "@/lib/consentimiento";

const ahora = new Date("2026-12-23T12:00:00Z");
const evento = (estado: EstadoEventoConsentimiento, dia: number) => ({
  estado,
  ocurridoEn: new Date(Date.UTC(2026, 11, dia, 12)),
});

describe("consentimiento vigente para promociones", () => {
  it("no supone aceptación sin registro ni por un hecho futuro o inválido", () => {
    expect(consentimientoVigente([], ahora)).toBe("sin_registro");
    expect(consentimientoVigente([
      evento("otorgado", 24), { estado: "retirado", ocurridoEn: new Date(NaN) },
    ], ahora)).toBe("sin_registro");
  });

  it("la baja gana el empate en cualquier orden, incluso en el instante evaluado", () => {
    const otorgado = evento("otorgado", 23);
    const retirado = evento("retirado", 23);
    expect(consentimientoVigente([otorgado, retirado], ahora)).toBe("baja");
    expect(consentimientoVigente([retirado, otorgado], ahora)).toBe("baja");
  });

  it("solo un otorgamiento posterior y ya ocurrido supera la baja", () => {
    const baja = evento("retirado", 22);
    expect(consentimientoVigente([baja, evento("otorgado", 21), evento("otorgado", 24)], ahora)).toBe("baja");
    expect(consentimientoVigente([evento("otorgado", 23), baja], ahora)).toBe("otorgado");
  });

  it("una baja futura no invalida un consentimiento anterior en la evaluación histórica", () => {
    expect(consentimientoVigente([evento("retirado", 24), evento("otorgado", 23)], ahora)).toBe("otorgado");
  });
});
