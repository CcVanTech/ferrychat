import { describe, expect, it } from "vitest";
import { altaManualLista } from "@/lib/contacto-manual";
import { normalizeImportPhone } from "@/lib/contact-import";
import { catalogoACsv, interpretarFila, leerCsvInventario } from "@/lib/inventario-csv";
import { DEFAULT_CURRENCY, formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import { formatearFechaYHora } from "@/lib/fechas";
import { telefonoInternacional } from "@/lib/region";
import { DEFAULT_TEMPLATE_LANGUAGE, isTemplateLanguage } from "@/lib/template-languages";
import { DEFAULT_TIMEZONE } from "@/server/agenda/settings";

/** Valores de una instalación nueva: Ecuador y dólar. */
describe("Ecuador por defecto", () => {
  it("zona, moneda y plantilla", () => {
    expect(DEFAULT_TIMEZONE).toBe("America/Guayaquil");
    expect(DEFAULT_CURRENCY).toBe("USD");
    expect(DEFAULT_TEMPLATE_LANGUAGE).toBe("es");
    expect(isTemplateLanguage(DEFAULT_TEMPLATE_LANGUAGE)).toBe(true);
  });

  it("los importes conservan el punto decimal y se leen de vuelta sin cambiar de magnitud", () => {
    const visto = formatMoneyCents(123_450, "USD")!;
    expect(visto).toContain("1,234.50");
    for (const escrito of [visto, "1.234,50", "1,234.50", "1234,50", "1234.50", "USD 1.234,50"]) {
      expect(parseMoneyToCents(escrito), escrito).toBe(123_450);
    }
    for (const miles of ["1.234", "1,234"]) expect(parseMoneyToCents(miles), miles).toBe(123_400);
  });

  it("el CSV sale sin separador de millares y vuelve con los mismos centavos", () => {
    const csv = catalogoACsv([{ sku: "A-1", name: "Cable", unit: "m", priceMinor: 123_450, taxRateBps: 1500, stock: 3, minimumStock: 0, active: true, updatedAt: "2026-12-27T00:00:00Z" }]);
    expect(csv).toContain(";1234,50;1500;");
    const leido = leerCsvInventario(csv);
    if (!leido.ok) throw new Error(leido.error);
    expect(interpretarFila(leido.filas[0]!)).toMatchObject({ ok: true, campos: { priceMinor: 123_450, taxRateBps: 1500 } });
  });

  it("un pedido de las 19:30 en Guayaquil sigue siendo de ese día", () => {
    expect(formatearFechaYHora("2026-12-23T00:30:00Z", { hoy: "2026-12-27" })).toBe("22 dic · 19:30");
  });

  it.each([
    ["0991234567", "593991234567"],
    ["099 123 4567", "593991234567"],
    ["+593 99 123 4567", "593991234567"],
    ["+593 099 123 4567", "593991234567"],
    ["02 234 5678", "59322345678"],
    ["+52 1 55 1234 5678", "525512345678"],
  ])("teléfono %s", (entrada, esperado) => {
    expect(normalizeImportPhone(entrada)).toEqual({ ok: true, phone: esperado });
    expect(altaManualLista("Ana", entrada)).toBe(true);
  });

  it("sin el 0 no se adivina el país, y lo de otros países queda igual", () => {
    expect(normalizeImportPhone("991234567")).toEqual({ ok: false, reason: "sin_codigo_pais" });
    expect(normalizeImportPhone("5512345678")).toEqual({ ok: false, reason: "sin_codigo_pais" });
    for (const otro of ["5215512345678", "5491112345678", "01112345678", "0012125550100"]) {
      expect(telefonoInternacional(otro), otro).toBe(otro);
    }
  });
});
