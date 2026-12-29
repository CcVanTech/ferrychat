import { describe, expect, it } from "vitest";
import {
  dentroDeRango,
  fechaDeTexto,
  fechaISOHoy,
  normalizarFiltroFecha,
  rangoDeFiltro,
  resumenFiltroFecha,
} from "@/lib/filtro-fechas";

/** 080 — Filtro por fecha de Pedidos e Inventario, con límites de día LOCAL. */

/** Medianoche local del día indicado (mes 1-12). */
const dia = (anio: number, mes: number, d: number, h = 0, min = 0) =>
  new Date(anio, mes - 1, d, h, min).getTime();

const ahora = new Date(2026, 11, 6, 15, 30); // domingo 6 de diciembre de 2026

describe("rangoDeFiltro", () => {
  it("«todas» no restringe", () => {
    expect(rangoDeFiltro("todas", { ahora })).toBeNull();
  });

  it("«hoy» va de las 00:00 a las 00:00 del día siguiente, en hora local", () => {
    expect(rangoDeFiltro("hoy", { ahora })).toEqual({
      desde: dia(2026, 12, 6),
      hasta: dia(2026, 12, 7),
    });
    // El fin es exclusivo: las 23:59:59.999 de hoy entran, las 00:00 de mañana no.
    expect(dentroDeRango(new Date(dia(2026, 12, 6)), rangoDeFiltro("hoy", { ahora }))).toBe(true);
    expect(dentroDeRango(new Date(dia(2026, 12, 6, 23, 59)), rangoDeFiltro("hoy", { ahora }))).toBe(true);
    expect(dentroDeRango(new Date(dia(2026, 12, 7)), rangoDeFiltro("hoy", { ahora }))).toBe(false);
    expect(dentroDeRango(new Date(dia(2026, 12, 5, 23, 59)), rangoDeFiltro("hoy", { ahora }))).toBe(false);
  });

  it("«ayer» es el día anterior completo, aunque cambie el mes", () => {
    const primero = new Date(2026, 11, 1, 8, 0); // 1 de diciembre
    expect(rangoDeFiltro("ayer", { ahora: primero })).toEqual({
      desde: dia(2026, 11, 30),
      hasta: dia(2026, 12, 1),
    });
  });

  it("«últimos 7 días» incluye hoy y los seis anteriores", () => {
    expect(rangoDeFiltro("7d", { ahora })).toEqual({
      desde: dia(2026, 11, 30),
      hasta: dia(2026, 12, 7),
    });
  });

  it("«este mes» termina el día 1 del mes siguiente (cambio de año incluido)", () => {
    expect(rangoDeFiltro("mes", { ahora })).toEqual({
      desde: dia(2026, 12, 1),
      hasta: dia(2027, 1, 1),
    });
    const enero = new Date(2026, 0, 10, 12, 0);
    expect(rangoDeFiltro("mes", { ahora: enero })).toEqual({
      desde: dia(2026, 1, 1),
      hasta: dia(2026, 2, 1),
    });
  });

  it("«mes pasado» cruza el año cuando enero mira a diciembre", () => {
    const enero = new Date(2026, 0, 10, 12, 0);
    expect(rangoDeFiltro("mes-pasado", { ahora: enero })).toEqual({
      desde: dia(2025, 12, 1),
      hasta: dia(2026, 1, 1),
    });
    expect(rangoDeFiltro("mes-pasado", { ahora })).toEqual({
      desde: dia(2026, 11, 1),
      hasta: dia(2026, 12, 1),
    });
  });

  it("«este año» va del 1 de enero al 1 de enero siguiente", () => {
    expect(rangoDeFiltro("año", { ahora })).toEqual({
      desde: dia(2026, 1, 1),
      hasta: dia(2027, 1, 1),
    });
  });

  it("«personalizado» toma los dos días completos (fin exclusivo del día siguiente)", () => {
    expect(
      rangoDeFiltro("personalizado", { ahora, desde: "2026-02-10", hasta: "2026-02-12" })
    ).toEqual({ desde: dia(2026, 2, 10), hasta: dia(2026, 2, 13) });
  });

  it("un personalizado invertido se endereza", () => {
    expect(
      rangoDeFiltro("personalizado", { ahora, desde: "2026-02-12", hasta: "2026-02-10" })
    ).toEqual({ desde: dia(2026, 2, 10), hasta: dia(2026, 2, 13) });
  });

  it("un personalizado con una sola punta deja el otro extremo abierto", () => {
    expect(
      rangoDeFiltro("personalizado", { ahora, desde: "2026-02-10" })
    ).toEqual({ desde: dia(2026, 2, 10), hasta: Number.POSITIVE_INFINITY });
    expect(
      rangoDeFiltro("personalizado", { ahora, hasta: "2026-02-10" })
    ).toEqual({ desde: Number.NEGATIVE_INFINITY, hasta: dia(2026, 2, 11) });
  });

  it("un personalizado sin fechas no restringe", () => {
    expect(rangoDeFiltro("personalizado", { ahora })).toBeNull();
  });

  it("una fecha futura se recorta a hoy (y el fin sigue siendo exclusivo)", () => {
    expect(
      rangoDeFiltro("personalizado", { ahora, desde: "2026-12-20", hasta: "2026-12-25" })
    ).toEqual({ desde: dia(2026, 12, 6), hasta: dia(2026, 12, 7) });
    // Hoy sí se permite tal cual.
    expect(
      rangoDeFiltro("personalizado", { ahora, desde: "2026-12-06", hasta: "2026-12-06" })
    ).toEqual({ desde: dia(2026, 12, 6), hasta: dia(2026, 12, 7) });
    // Un solo extremo futuro también se recorta.
    expect(
      rangoDeFiltro("personalizado", { ahora, desde: "2026-12-20" })
    ).toEqual({ desde: dia(2026, 12, 6), hasta: Number.POSITIVE_INFINITY });
    expect(
      rangoDeFiltro("personalizado", { ahora, hasta: "2026-12-20" })
    ).toEqual({ desde: Number.NEGATIVE_INFINITY, hasta: dia(2026, 12, 7) });
    // Un extremo pasado se respeta; el futuro se recorta.
    expect(
      rangoDeFiltro("personalizado", { ahora, desde: "2026-12-01", hasta: "2026-12-20" })
    ).toEqual({ desde: dia(2026, 12, 1), hasta: dia(2026, 12, 7) });
  });
});

describe("fechaISOHoy", () => {
  it("usa el día de la zona del negocio, no UTC", () => {
    // 05:05Z del 6 todavía es el 5 en Ciudad de México.
    expect(fechaISOHoy(new Date("2026-12-06T05:05:00Z"), "America/Mexico_City")).toBe("2026-12-05");
    expect(fechaISOHoy(new Date("2026-12-06T05:05:00Z"), "UTC")).toBe("2026-12-06");
    expect(fechaISOHoy(new Date("2027-01-01T12:00:00Z"), "UTC")).toBe("2027-01-01");
  });
});

describe("resumenFiltroFecha", () => {
  it("el mismo día no repite la fecha", () => {
    expect(resumenFiltroFecha({ tipo: "personalizado", desde: "2026-12-04", hasta: "2026-12-04" }))
      .toBe("4 dic");
  });

  it("un rango se muestra con guion y mes corto", () => {
    expect(resumenFiltroFecha({ tipo: "personalizado", desde: "2026-12-04", hasta: "2026-12-06" }))
      .toBe("4 dic – 6 dic");
    expect(resumenFiltroFecha({ tipo: "personalizado", desde: "2026-01-31", hasta: "2026-02-01" }))
      .toBe("31 ene – 1 feb");
  });

  it("un solo extremo se dice «Desde» o «Hasta»", () => {
    expect(resumenFiltroFecha({ tipo: "personalizado", desde: "2026-12-04" })).toBe("Desde 4 dic");
    expect(resumenFiltroFecha({ tipo: "personalizado", hasta: "2026-12-04" })).toBe("Hasta 4 dic");
  });

  it("sin fechas no hay resumen (y tampoco fuera de «personalizado»)", () => {
    expect(resumenFiltroFecha({ tipo: "personalizado" })).toBeNull();
    expect(resumenFiltroFecha({ tipo: "hoy" })).toBeNull();
    expect(resumenFiltroFecha({ tipo: "todas" })).toBeNull();
  });

  it("una fecha inválida no cuenta; si la otra vale, queda el extremo", () => {
    expect(resumenFiltroFecha({ tipo: "personalizado", desde: "2026-02-31" })).toBeNull();
    expect(resumenFiltroFecha({
      tipo: "personalizado", desde: "2026-02-31", hasta: "2026-12-06",
    })).toBe("Hasta 6 dic");
  });

  it("un rango invertido se muestra en el orden aplicado", () => {
    expect(resumenFiltroFecha({ tipo: "personalizado", desde: "2026-12-06", hasta: "2026-12-04" }))
      .toBe("4 dic – 6 dic");
  });
});

describe("dentroDeRango", () => {
  const rango = rangoDeFiltro("hoy", { ahora });

  it("sin rango todo entra", () => {
    expect(dentroDeRango(new Date(dia(2020, 1, 1)), null)).toBe(true);
  });

  it("acepta un ISO con el día local correcto y rechaza el de al lado", () => {
    expect(dentroDeRango(new Date(2026, 11, 6, 10, 0).toISOString(), rango)).toBe(true);
    expect(dentroDeRango(new Date(2026, 11, 7, 0, 0).toISOString(), rango)).toBe(false);
  });

  it("una fecha ilegible queda fuera", () => {
    expect(dentroDeRango("no-es-fecha", rango)).toBe(false);
  });
});

describe("fechaDeTexto", () => {
  it("lee AAAA-MM-DD como día local", () => {
    expect(fechaDeTexto("2026-02-10")?.getTime()).toBe(dia(2026, 2, 10));
  });

  it("rechaza formatos inválidos y días que no existen", () => {
    expect(fechaDeTexto("2026-2-10")).toBeNull();
    expect(fechaDeTexto("2026-02-31")).toBeNull();
    expect(fechaDeTexto(undefined)).toBeNull();
  });
});

describe("normalizarFiltroFecha", () => {
  it("lo desconocido cae a «todas»", () => {
    expect(normalizarFiltroFecha(null)).toEqual({ tipo: "todas" });
    expect(normalizarFiltroFecha({ tipo: "semana" })).toEqual({ tipo: "todas" });
    expect(normalizarFiltroFecha("hoy")).toEqual({ tipo: "todas" });
  });

  it("las fechas solo sobreviven con «personalizado»", () => {
    expect(normalizarFiltroFecha({ tipo: "hoy", desde: "2026-02-10" })).toEqual({ tipo: "hoy" });
    expect(
      normalizarFiltroFecha({ tipo: "personalizado", desde: "2026-02-10", hasta: "2026-02-12" })
    ).toEqual({ tipo: "personalizado", desde: "2026-02-10", hasta: "2026-02-12" });
  });

  it("descarta una fecha con forma inválida sin perder el tipo", () => {
    expect(
      normalizarFiltroFecha({ tipo: "personalizado", desde: "ayer", hasta: "2026-02-12" })
    ).toEqual({ tipo: "personalizado", hasta: "2026-02-12" });
  });
});
