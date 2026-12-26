import { describe, expect, it } from "vitest";
import { leerAlcanceBorrado } from "@/server/privacidad/alcance-borrado";

const base = "http://localhost/api/conversations/cv_123";

describe("026/118 — alcance de borrado sin ambigüedades", () => {
  it("sin parámetro o contacto=0 es solo hilo (contrato legítimo)", () => {
    expect(leerAlcanceBorrado(base)).toEqual({ ok: true, alcance: "hilo" });
    expect(leerAlcanceBorrado(`${base}?contacto=0`)).toEqual({ ok: true, alcance: "hilo" });
    expect(leerAlcanceBorrado(`${base}?otro=1`)).toEqual({ ok: true, alcance: "hilo" });
  });

  it("contacto=1 solicita eliminación de persona", () => {
    expect(leerAlcanceBorrado(`${base}?contacto=1`)).toEqual({ ok: true, alcance: "contacto" });
  });

  it.each([
    `${base}?contacto=`,
    `${base}?contacto=2`,
    `${base}?contacto=si`,
    `${base}?contacto`,
    `${base}?contacto=1&contacto=0`,
    `${base}?contacto=0&contacto=1`,
    `${base}?contacto=1&contacto=1`,
    `${base}?contacto=1&contacto=`,
  ])("valores desconocidos o duplicados no caen a hilo: %s", (url) => {
    expect(leerAlcanceBorrado(url)).toEqual({ ok: false, motivo: "query_invalida" });
  });
});
