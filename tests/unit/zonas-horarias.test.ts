import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ZonaHorariaClient } from "@/components/settings/zona-horaria-client";
import {
  HABITUALES,
  buscarZonas,
  desfaseMinutos,
  fraseHora,
  opcionesDeZona,
  textoDesfase,
} from "@/lib/zonas-horarias";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const ENERO = new Date("2026-01-15T15:15:00Z");
const JULIO = new Date("2026-07-15T15:15:00Z");

const opciones = opcionesDeZona(ENERO, "America/Guayaquil");
const zonas = (texto: string) => buscarZonas(opciones, texto).map((o) => o.zona);

describe("desfase", () => {
  it("cambia con el horario de verano", () => {
    expect(desfaseMinutos("America/New_York", ENERO)).toBe(-300);
    expect(desfaseMinutos("America/New_York", JULIO)).toBe(-240);
  });

  it("escribe horas enteras, medias horas y cuartos", () => {
    expect(textoDesfase(desfaseMinutos("America/Guayaquil", ENERO))).toBe("UTC−5");
    expect(textoDesfase(desfaseMinutos("Asia/Calcutta", ENERO))).toBe("UTC+5:30");
    expect(textoDesfase(desfaseMinutos("Asia/Katmandu", ENERO))).toBe("UTC+5:45");
    expect(textoDesfase(0)).toBe("UTC+0");
  });

  it("dice la hora de la zona", () => {
    expect(fraseHora("America/Guayaquil", ENERO)).toBe("Ahora son las 10:15 en esta zona");
    expect(fraseHora("America/Guayaquil", new Date("2026-01-15T06:05:00Z"))).toBe("Ahora es la 1:05 en esta zona");
  });
});

describe("lista de zonas", () => {
  it("pone las habituales primero y el resto por desfase", () => {
    expect(opciones.slice(0, HABITUALES.length).map((o) => o.zona)).toEqual(HABITUALES.map(([z]) => z));
    const resto = opciones.slice(HABITUALES.length).map((o) => o.desfase);
    expect(resto).toEqual([...resto].sort((a, b) => a - b));
    expect(opciones[0]!.etiqueta).toBe("Ecuador (Quito, Guayaquil) · UTC−5");
    expect(opciones.find((o) => o.zona === "America/Caracas")!.etiqueta).toBe("America / Caracas · UTC−4");
  });

  it("no repite zonas ni etiquetas", () => {
    expect(new Set(opciones.map((o) => o.zona)).size).toBe(opciones.length);
    expect(opciones.map((o) => o.zona)).not.toContain("America/Buenos_Aires");
  });

  it("conserva una zona guardada que no está en la lista", () => {
    for (const guardada of ["America/Buenos_Aires", "Etc/GMT+3"]) {
      expect(opcionesDeZona(ENERO, guardada).map((o) => o.zona)).toContain(guardada);
    }
  });
});

describe("búsqueda", () => {
  it("ignora acentos y mayúsculas y busca por país o ciudad", () => {
    expect(zonas("PERU")).toContain("America/Lima");
    expect(zonas("méxico")).toContain("America/Mexico_City");
    expect(zonas("quito")).toEqual(["America/Guayaquil"]);
    expect(zonas("japon")).toContain("Asia/Tokyo");
    expect(zonas("venezuela")).toContain("America/Caracas");
    expect(zonas("kolkata")).toContain("Asia/Calcutta");
  });

  it("busca por nombre IANA", () => {
    expect(zonas("America/Caracas")).toEqual(["America/Caracas"]);
    expect(zonas("buenos_aires")).toContain("America/Argentina/Buenos_Aires");
  });

  it.each(["utc-5", "UTC −5", "-5", "gmt-5", "-05:00", "−0500"])("entiende el desfase «%s»", (texto) => {
    const halladas = buscarZonas(opciones, texto);
    expect(halladas.map((o) => o.zona)).toContain("America/Guayaquil");
    expect(new Set(halladas.map((o) => o.desfase))).toEqual(new Set([-300]));
  });

  it("distingue las medias horas", () => {
    expect(new Set(buscarZonas(opciones, "+5").map((o) => o.desfase))).toEqual(new Set([300]));
    expect(new Set(buscarZonas(opciones, "utc+5:30").map((o) => o.desfase))).toEqual(new Set([330]));
  });

  it("sin coincidencias, lista vacía", () => {
    expect(zonas("zzzz")).toEqual([]);
  });
});

describe("campo de zona horaria", () => {
  it("se dibuja en el servidor sin desfase ni hora (evita el error de hidratación)", () => {
    const html = renderToStaticMarkup(createElement(ZonaHorariaClient, { inicial: "America/Guayaquil" }));
    expect(html).toContain('role="combobox"');
    expect(html).toContain('value="Ecuador (Quito, Guayaquil)"');
    expect(html).not.toContain("UTC");
    expect(html).not.toContain("Ahora");
  });
});
