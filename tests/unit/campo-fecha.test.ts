import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { borrarEnFecha, formatearMascaraFecha, revisarFecha } from "@/lib/campo-fecha";

describe("097 — CampoFecha: máscara y pegado", () => {
  it("inserta los guiones mientras se teclea", () => {
    expect(formatearMascaraFecha("2")).toBe("2");
    expect(formatearMascaraFecha("2026")).toBe("2026");
    expect(formatearMascaraFecha("20261")).toBe("2026-1");
    expect(formatearMascaraFecha("202612")).toBe("2026-12");
    expect(formatearMascaraFecha("2026122")).toBe("2026-12-2");
    expect(formatearMascaraFecha("20261225")).toBe("2026-12-25");
    expect(formatearMascaraFecha("2026122599")).toBe("2026-12-25");
  });

  it("acepta pegar la fecha con o sin guiones (y con separadores raros)", () => {
    expect(formatearMascaraFecha("2026-12-25")).toBe("2026-12-25");
    expect(formatearMascaraFecha(" 2026/12/25 ")).toBe("2026-12-25");
    expect(formatearMascaraFecha("2026 12 25")).toBe("2026-12-25");
  });
});

describe("097 — CampoFecha: validación y emisión de ISO", () => {
  it("emite la fecha ISO solo cuando está completa y es real", () => {
    expect(revisarFecha("20261225")).toEqual({ estado: "valida", texto: "2026-12-25", iso: "2026-12-25" });
    expect(revisarFecha("2026-12-25")).toEqual({ estado: "valida", texto: "2026-12-25", iso: "2026-12-25" });
    expect(revisarFecha("2028-02-29")).toEqual({ estado: "valida", texto: "2028-02-29", iso: "2028-02-29" });
  });

  it("marca inválida la fecha que no existe y no emite valor", () => {
    expect(revisarFecha("2026-02-30")).toEqual({ estado: "invalida", texto: "2026-02-30", iso: "" });
    expect(revisarFecha("2027-02-29").estado).toBe("invalida");
    expect(revisarFecha("2026-13-01").estado).toBe("invalida");
    expect(revisarFecha("2026-00-10").estado).toBe("invalida");
  });

  it("incompleta o vacía no emite valor", () => {
    expect(revisarFecha("")).toEqual({ estado: "vacia", texto: "", iso: "" });
    expect(revisarFecha("2026-12")).toEqual({ estado: "incompleta", texto: "2026-12", iso: "" });
    expect(revisarFecha("2026122")).toEqual({ estado: "incompleta", texto: "2026-12-2", iso: "" });
  });

  it("respeta min y max con estados propios y sin emitir", () => {
    const limites = { min: "2026-12-01", max: "2026-12-31" };
    expect(revisarFecha("2026-11-30", limites)).toEqual({ estado: "antes-de-min", texto: "2026-11-30", iso: "" });
    expect(revisarFecha("2027-01-01", limites)).toEqual({ estado: "despues-de-max", texto: "2027-01-01", iso: "" });
    expect(revisarFecha("2026-12-01", limites).iso).toBe("2026-12-01");
    expect(revisarFecha("2026-12-31", limites).iso).toBe("2026-12-31");
  });
});

describe("097 — CampoFecha: borrado a través de los guiones", () => {
  it("Retroceso justo después de un guion borra el dígito anterior", () => {
    // «2026-12-|25»: borra el 2 del mes y queda «2026-12-5» con cursor tras el 5.
    expect(borrarEnFecha("2026-12-25", 8, 8, "Backspace")).toEqual({ texto: "2026-12-5", cursor: 6 });
    // «2026-|12-25»: borra el 6 del año.
    expect(borrarEnFecha("2026-12-25", 5, 5, "Backspace")).toEqual({ texto: "2021-22-5", cursor: 3 });
  });

  it("Supr justo antes de un guion borra el dígito siguiente", () => {
    expect(borrarEnFecha("2026-12-25", 4, 4, "Delete")).toEqual({ texto: "2026-22-5", cursor: 4 });
    expect(borrarEnFecha("2026-12-25", 7, 7, "Delete")).toEqual({ texto: "2026-12-5", cursor: 7 });
  });

  it("en posiciones normales deja que el navegador borre", () => {
    expect(borrarEnFecha("2026-12-25", 10, 10, "Backspace")).toBeNull();
    expect(borrarEnFecha("2026-12-25", 3, 3, "Backspace")).toBeNull();
    expect(borrarEnFecha("2026-12-25", 0, 10, "Backspace")).toBeNull();
  });
});

describe("097 — CampoFecha: HTML del campo", () => {
  it("es un input de texto numérico con placeholder AAAA-MM-DD y no un date nativo", () => {
    const html = renderToStaticMarkup(
      createElement(CampoFecha, {
        value: "2026-12-25",
        onChange: () => {},
        id: "fecha-prueba",
        name: "fecha",
        required: true,
        "aria-label": "Fecha de prueba",
        min: "2026-12-01",
        max: "2026-12-31",
      })
    );
    expect(html).toContain('type="text"');
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('placeholder="AAAA-MM-DD"');
    expect(html).toContain('value="2026-12-25"');
    expect(html).toContain('id="fecha-prueba"');
    expect(html).toContain('name="fecha"');
    expect(html).toContain('aria-label="Fecha de prueba"');
    expect(html).toContain('max="2026-12-31"');
    expect(html).not.toContain('type="date"');
  });

  it("sin showPicker (SSR) no pinta el botón; el campo sigue disponible", () => {
    const html = renderToStaticMarkup(
      createElement(CampoFecha, { value: "", onChange: () => {}, "aria-label": "Fecha" })
    );
    expect(html).toContain('type="text"');
    expect(html).not.toContain("Elegir fecha en el calendario");
  });
});
