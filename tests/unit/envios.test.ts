import { describe, expect, it } from "vitest";
import {
  agruparPorDia, cambioDeEnvioSchema, diaDeDespacho, esEnvioElegible, origenDelDia, tituloDeDia,
} from "@/lib/envios";
import { appNavGroups, settingsSections } from "@/lib/nav";

const p = (id: string, shipDate: string | null, deliveryDate: string | null) => ({ id, shipDate, deliveryDate });

describe("Envíos: qué se despacha", () => {
  it("solo domicilio en Confirmado o Preparando", () => {
    expect(esEnvioElegible({ status: "confirmado", deliveryType: "domicilio" })).toBe(true);
    expect(esEnvioElegible({ status: "preparando", deliveryType: "domicilio" })).toBe(true);
    for (const status of ["borrador", "entregado", "cancelado"]) {
      expect(esEnvioElegible({ status, deliveryType: "domicilio" })).toBe(false);
    }
    expect(esEnvioElegible({ status: "confirmado", deliveryType: "retiro" })).toBe(false);
  });
});

describe("Envíos: día de despacho = ship_date ?? delivery_date ?? sin fecha", () => {
  it("prefiere la fecha de despacho fijada", () => {
    expect(diaDeDespacho({ shipDate: "2026-12-22", deliveryDate: "2026-12-24" })).toBe("2026-12-22");
    expect(origenDelDia({ shipDate: "2026-12-22", deliveryDate: "2026-12-24" })).toBe("despacho");
  });
  it("cae a la fecha de entrega y luego a nada", () => {
    expect(diaDeDespacho({ shipDate: null, deliveryDate: "2026-12-24" })).toBe("2026-12-24");
    expect(origenDelDia({ shipDate: null, deliveryDate: "2026-12-24" })).toBe("entrega");
    expect(diaDeDespacho({ shipDate: null, deliveryDate: null })).toBeNull();
    expect(origenDelDia({})).toBeNull();
  });
  it("agrupa por día ascendente, «Sin fecha» al final y conserva el orden dentro del día", () => {
    const grupos = agruparPorDia([
      p("a", null, null), p("b", "2026-12-23", null), p("c", null, "2026-12-21"),
      p("d", "2026-12-21", "2026-12-30"), p("e", null, null), p("f", null, "2026-12-23"),
    ]);
    expect(grupos.map((g) => g.dia)).toEqual(["2026-12-21", "2026-12-23", null]);
    expect(grupos.map((g) => g.pedidos.map((x) => x.id))).toEqual([["c", "d"], ["b", "f"], ["a", "e"]]);
  });
  it("sin pedidos no hay grupos", () => expect(agruparPorDia([])).toEqual([]));
  it("un pedido con ship_date cuenta en SU día aunque la entrega pactada sea otra", () => {
    expect(agruparPorDia([p("x", "2026-12-22", "2026-12-25")]).map((g) => g.dia)).toEqual(["2026-12-22"]);
  });
});

describe("Envíos: título del grupo", () => {
  const ahora = new Date(2026, 11, 21, 10);
  it("Hoy, Mañana, otra fecha y sin fecha", () => {
    expect(tituloDeDia("2026-12-21", ahora)).toBe("Hoy · lunes 21 dic");
    expect(tituloDeDia("2026-12-22", ahora)).toBe("Mañana · martes 22 dic");
    expect(tituloDeDia("2026-12-25", ahora)).toBe("viernes 25 dic");
    expect(tituloDeDia(null, ahora)).toBe("Sin fecha");
  });
});

describe("Envíos: cambio en bloque (esquema)", () => {
  it("exige al menos una de las dos llaves y admite null para borrar la fecha", () => {
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"] }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipDate: null }).success).toBe(true);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipmentState: "en_camino" }).success).toBe(true);
  });
  it("rechaza estados, fechas y listas inválidos", () => {
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipmentState: "entregado" }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipDate: "2026-02-30" }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: [], shipDate: null }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a", "a"], shipDate: null }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipDate: null, status: "entregado" }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: Array.from({ length: 101 }, (_, i) => `o${i}`), shipDate: null }).success).toBe(false);
  });
});

describe("Envíos: navegación", () => {
  it("Envíos NO es una entrada nueva del menú lateral", () => {
    const enlaces = appNavGroups({ pedidos: true }).flatMap((g) => g.items.map((i: { href: string }) => i.href));
    expect(enlaces.some((h: string) => /envios/.test(h))).toBe(false);
  });
  it("Empresa e Impresión viven en Ajustes › Negocio, solo cuando se piden", () => {
    const negocio = (o: Parameters<typeof settingsSections>[0]) => settingsSections(o).find((s) => s.title === "Negocio")?.links ?? [];
    expect(negocio({ envios: true })).toEqual(expect.arrayContaining([
      { href: "/settings/company", label: "Empresa" }, { href: "/settings/printing", label: "Impresión" },
    ]));
    expect(negocio({}).some((l) => l.href === "/settings/company" || l.href === "/settings/printing")).toBe(false);
  });
});
