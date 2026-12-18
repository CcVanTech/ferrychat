import { describe, expect, it } from "vitest";
import { dentroDeVentana, modoDeEnvio, personalizar, primerNombre, resumenDeEnvio } from "@/lib/laboratorio";

const ahora = new Date("2026-12-17T12:00:00Z");
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000);

describe("personalizar", () => {
  it("reemplaza nombre, primer nombre, ciudad y segmento", () => {
    const t = "Hola {primer_nombre} ({nombre}) de {ciudad}: {segmento}";
    expect(personalizar(t, { name: "Lucía Mendoza", city: "Quito" }, "VIP")).toBe("Hola Lucía (Lucía Mendoza) de Quito: VIP");
  });
  it("sin ciudad deja vacío y no toca variables desconocidas", () => {
    expect(personalizar("{ciudad}|{otra}", { name: "Ana", city: null }, "x")).toBe("|{otra}");
  });
  it("reemplaza todas las repeticiones", () => {
    expect(personalizar("{nombre} {nombre}", { name: "Ana", city: null }, "")).toBe("Ana Ana");
  });
  it("primerNombre tolera espacios y vacío", () => {
    expect(primerNombre("  Pedro   Rivas ")).toBe("Pedro");
    expect(primerNombre("")).toBe("");
  });
});

describe("ventana de 24 h", () => {
  it("dentro, justo en el límite, fuera, sin entrante y fecha futura", () => {
    expect(dentroDeVentana(hace(2), ahora)).toBe(true);
    expect(dentroDeVentana(hace(24), ahora)).toBe(false);
    expect(dentroDeVentana(hace(30), ahora)).toBe(false);
    expect(dentroDeVentana(null, ahora)).toBe(false);
    expect(dentroDeVentana(new Date(ahora.getTime() + 1000), ahora)).toBe(false);
  });
});

describe("modo de envío y resumen", () => {
  it("fuera de ventana sin plantilla se omite", () => {
    expect(modoDeEnvio(true, false)).toBe("texto_libre");
    expect(modoDeEnvio(false, true)).toBe("plantilla");
    expect(modoDeEnvio(false, false)).toBe("omitido");
  });
  it("cuenta cada grupo", () => {
    const d = [{ dentro: true }, { dentro: false }, { dentro: false }];
    expect(resumenDeEnvio(d, true)).toEqual({ total: 3, textoLibre: 1, plantilla: 2, omitidos: 0 });
    expect(resumenDeEnvio(d, false)).toEqual({ total: 3, textoLibre: 1, plantilla: 0, omitidos: 2 });
    expect(resumenDeEnvio([], true).total).toBe(0);
  });
});
