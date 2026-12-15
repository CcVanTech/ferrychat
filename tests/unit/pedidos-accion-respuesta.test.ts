import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { detalleDeRespuesta, minipista, vacioDeLista } from "@/lib/pedidos-ui";
import { PistaProgreso } from "@/components/ui/pista-progreso";
import { AREA_44, AREA_44_CUADRADO } from "@/components/inbox/panel-pedidos-partes";

const detalle = { order: { status: "confirmado", id: "x" }, lines: [], history: [] };

describe("detalleDeRespuesta", () => {
  it("toma el detalle anidado que devuelve confirm/status", () => {
    expect(detalleDeRespuesta({ orderId: "x", changed: true, detalle })).toBe(detalle);
  });
  it("acepta el detalle plano que devuelve el PATCH", () => {
    expect(detalleDeRespuesta(detalle)).toBe(detalle);
  });
  it("sin detalle o torcido devuelve null (la pantalla relee)", () => {
    expect(detalleDeRespuesta({ orderId: "x", changed: true })).toBeNull();
    expect(detalleDeRespuesta(null)).toBeNull();
    expect(detalleDeRespuesta({ detalle: { order: { status: "raro" }, lines: [] } })).toBeNull();
    expect(detalleDeRespuesta({ detalle: { order: { status: "borrador" }, lines: "no" } })).toBeNull();
  });
});

describe("vacioDeLista", () => {
  it("solo pedidos anteriores y sin filtros de la persona: «sin en curso»", () => {
    expect(vacioDeLista(0, 0, 2, 2)).toBe("sin-en-curso");
  });
  it("con filtros de la persona: «con estos filtros»", () => {
    expect(vacioDeLista(1, 0, 2, 2)).toBe("filtros");
  });
  it("sin nada que decir cuando hay filas o no hay pedidos", () => {
    expect(vacioDeLista(0, 1, 2, 3)).toBeNull();
    expect(vacioDeLista(0, 0, 0, 0)).toBeNull();
  });
});

describe("minipista: etiqueta del paso", () => {
  it("nombra el paso actual y el cancelado", () => {
    expect(minipista("preparando").etiquetaPaso).toBe("Preparando");
    expect(minipista("cancelado").etiquetaPaso).toBe("Cancelado");
  });
});

describe("PistaProgreso (stepper de puntos)", () => {
  const pasos = [{ id: "a", etiqueta: "Borrador" }, { id: "b", etiqueta: "Confirmado" }];
  it("el paso actual lleva aria-current y se anuncia su posición", () => {
    const html = renderToStaticMarkup(h(PistaProgreso, { pasos, actual: "b", etiqueta: "Progreso" }));
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toContain("paso actual, 2 de 2");
    expect(html).toContain("h-3 w-3");
  });
  it("cancelado muestra solo el estado «Cancelado»", () => {
    const html = renderToStaticMarkup(h(PistaProgreso, { pasos, actual: "a", cancelado: true, etiqueta: "Progreso" }));
    expect(html).toContain("Cancelado");
    expect(html).not.toContain("aria-current");
    expect(html).not.toContain("Borrador");
  });
});

describe("área táctil", () => {
  it("amplía a 48 px (44 reales con zoom 0.93) sin agrandar lo visible", () => {
    expect(AREA_44).toContain("before:-inset-y-1.5");
    expect(AREA_44_CUADRADO).toContain("before:-inset-1.5");
  });
});
