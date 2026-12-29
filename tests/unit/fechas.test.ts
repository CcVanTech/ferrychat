import { describe, expect, it } from "vitest";
import {
  esFechaCivilValida,
  formatearFecha,
  formatearFechaYHora,
  formatearHora,
  hoyEnZona,
  sumarDiasCiviles,
} from "@/lib/fechas";
import { etiquetaDeFecha } from "@/lib/pedidos-entrega";

const MX = "America/Mexico_City";
const HOY = "2026-12-21";

describe("097 — formatearFecha (regla única de salida)", () => {
  it("escribe «día mes» sin cero inicial y omite el año si es el año en curso", () => {
    expect(formatearFecha("2026-01-05", { zona: "UTC", hoy: HOY })).toBe("5 ene");
    expect(formatearFecha("2026-12-22", { zona: "UTC", hoy: HOY })).toBe("22 dic");
  });

  it("añade «, año» cuando no es el año en curso de la zona del negocio", () => {
    expect(formatearFecha("2027-12-22", { zona: "UTC", hoy: HOY })).toBe("22 dic, 2027");
    expect(formatearFecha("2025-03-10", { zona: "UTC", hoy: HOY })).toBe("10 mar, 2025");
  });

  it("el cambio de año lo decide «hoy» en la zona del negocio, no en UTC", () => {
    // 23:30 del 31 dic en CDMX: en México aún es 2026; en UTC ya es 2027.
    const instante = new Date("2026-12-31T23:30:00-06:00");
    expect(hoyEnZona(instante, MX)).toBe("2026-12-31");
    expect(hoyEnZona(instante, "UTC")).toBe("2027-01-01");
    expect(formatearFecha("2027-01-01", { zona: MX, hoy: instante })).toBe("1 ene, 2027");
    expect(formatearFecha("2027-01-01", { zona: "UTC", hoy: instante })).toBe("1 ene");
    expect(formatearFecha("2026-12-31", { zona: MX, hoy: instante })).toBe("31 dic");
  });

  it("valida fechas reales y bisiestos", () => {
    expect(esFechaCivilValida("2028-02-29")).toBe(true);
    expect(esFechaCivilValida("2027-02-29")).toBe(false);
    expect(esFechaCivilValida("2026-02-30")).toBe(false);
    expect(formatearFecha("2026-02-30", { zona: "UTC", hoy: HOY })).toBe("");
    expect(formatearFecha("2028-02-29", { zona: "UTC", hoy: "2028-06-01" })).toBe("29 feb");
  });

  it("una fecha civil no se corre de día en ninguna zona", () => {
    for (const zona of ["Pacific/Kiritimati", "Pacific/Pago_Pago", MX, "UTC"]) {
      expect(formatearFecha("2026-12-22", { zona, hoy: "2026-06-01" })).toBe("22 dic");
    }
  });

  it("un Date y un ISO con hora se formatean igual, en la zona pedida", () => {
    // 23:54 del 22 dic en CDMX = 05:54Z del 23.
    const iso = "2026-12-23T05:54:00Z";
    expect(formatearFecha(new Date(iso), { zona: MX, hoy: HOY })).toBe("22 dic");
    expect(formatearFecha(iso, { zona: MX, hoy: HOY })).toBe("22 dic");
    expect(formatearFechaYHora(iso, { zona: MX, hoy: HOY })).toBe("22 dic · 23:54");
    expect(formatearFechaYHora(iso, { zona: "UTC", hoy: HOY })).toBe("23 dic · 05:54");
    expect(formatearFechaYHora("2027-12-23T05:54:00Z", { zona: MX, hoy: "2028-06-01" })).toBe("22 dic, 2027 · 23:54");
  });

  it("conserva relativos solo donde la pantalla los pide", () => {
    expect(formatearFecha("2026-12-21", { zona: "UTC", hoy: HOY, relativa: "hoy-ayer" })).toBe("Hoy");
    expect(formatearFecha("2026-12-20", { zona: "UTC", hoy: HOY, relativa: "hoy-ayer" })).toBe("Ayer");
    expect(formatearFecha("2026-12-22", { zona: "UTC", hoy: HOY, relativa: "hoy-ayer" })).toBe("22 dic");
    expect(formatearFecha("2026-12-22", { zona: "UTC", hoy: HOY, relativa: "hoy-manana" })).toBe("Mañana");
    expect(formatearFecha("2026-12-21", { zona: "UTC", hoy: HOY, relativa: "hoy-manana" })).toBe("Hoy");
    expect(formatearFecha("2026-12-20", { zona: "UTC", hoy: HOY, relativa: "hoy-manana" })).toBe("20 dic");
    expect(etiquetaDeFecha("2026-12-27", new Date("2026-12-27T12:00:00-06:00"), MX)).toBe("Hoy");
    expect(etiquetaDeFecha("2027-01-01", new Date("2026-12-31T23:30:00-06:00"), MX)).toBe("Mañana");
  });

  it("hora: HH:mm en 24 h; una fecha civil no tiene hora", () => {
    expect(formatearHora("2026-12-22T23:54:00Z", { zona: "UTC" })).toBe("23:54");
    expect(formatearHora("2026-12-22", { zona: "UTC" })).toBe("");
    expect(formatearFechaYHora("2026-12-22", { zona: "UTC", hoy: HOY })).toBe("22 dic");
  });

  it("valores inválidos degradan a vacío sin lanzar", () => {
    expect(formatearFecha("", { zona: "UTC" })).toBe("");
    expect(formatearFecha("no-es-fecha", { zona: "UTC" })).toBe("");
    expect(formatearFecha(new Date("invalida"), { zona: "UTC" })).toBe("");
    expect(formatearFechaYHora("no-es-fecha", { zona: "UTC" })).toBe("");
  });

  it("la aritmética civil cruza año y bisiesto sin zona", () => {
    expect(sumarDiasCiviles("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDiasCiviles("2028-02-28", 1)).toBe("2028-02-29");
    expect(sumarDiasCiviles("2027-02-28", 1)).toBe("2027-03-01");
    expect(sumarDiasCiviles("2026-02-30", 1)).toBeNull();
  });
});
