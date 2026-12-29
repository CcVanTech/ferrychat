import { describe, expect, it } from "vitest";
import {
  NAV_ESCRITORIO_COOKIE,
  NAV_ESCRITORIO_COOKIE_MAX_AGE,
  NAV_ESCRITORIO_POR_DEFECTO,
  normalizarNavegacionEscritorio,
} from "@/lib/nav-escritorio";

/**
 * Prototipo A/B — Navegación de escritorio: lateral por defecto y preferencia
 * personal local (cookie). Una cookie ausente o manipulada nunca cambia el
 * comportamiento de siempre; móvil y tableta no dependen de esta preferencia.
 */
describe("navegación de escritorio (cookie local)", () => {
  it("por defecto es lateral", () => {
    expect(NAV_ESCRITORIO_POR_DEFECTO).toBe("lateral");
    expect(normalizarNavegacionEscritorio(undefined)).toBe("lateral");
    expect(normalizarNavegacionEscritorio(null)).toBe("lateral");
    expect(normalizarNavegacionEscritorio("")).toBe("lateral");
  });

  it("solo «superior» activa la barra superior; cualquier otro valor cae a lateral", () => {
    expect(normalizarNavegacionEscritorio("superior")).toBe("superior");
    expect(normalizarNavegacionEscritorio("SUPERIOR")).toBe("lateral");
    expect(normalizarNavegacionEscritorio("lateral")).toBe("lateral");
    expect(normalizarNavegacionEscritorio("basura")).toBe("lateral");
  });

  it("la cookie es propia de la navegación y dura un año", () => {
    expect(NAV_ESCRITORIO_COOKIE).toBe("ferrychat-nav-escritorio");
    expect(NAV_ESCRITORIO_COOKIE).not.toBe("ferrychat-apariencia");
    expect(NAV_ESCRITORIO_COOKIE_MAX_AGE).toBe(60 * 60 * 24 * 365);
  });
});
