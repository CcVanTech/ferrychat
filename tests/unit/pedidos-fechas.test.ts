import { describe, expect, it } from "vitest";
import {
  agruparPedidosPorDia,
  diaDePedido,
  fechaCortaConAnio,
  fechaYHoraDePedido,
  horaDePedido,
} from "@/lib/pedidos-fechas";

/**
 * 080 — Fecha y hora de los pedidos.
 *
 * Todo se prueba con una zona explícita (`UTC`) y con `ahora` inyectado: la
 * prueba no puede depender de la zona del entorno que la corre.
 */

const pedido = (id: string, createdAt: string) => ({ id, createdAt });

describe("fecha corta con año (columna con hora aparte)", () => {
  const hoy = new Date("2026-12-21T12:00:00Z");
  it("devuelve «4 dic» en el año actual y «4 dic, 2026» en otro; vacío si no es una fecha", () => {
    expect(fechaCortaConAnio("2026-12-05T02:45:00Z", "America/Mexico_City", hoy)).toBe("4 dic");
    expect(fechaCortaConAnio("2026-12-05T02:45:00Z", "America/Mexico_City", new Date("2027-01-01T12:00:00Z"))).toBe("4 dic, 2026");
    expect(fechaCortaConAnio("no-es-fecha", "UTC")).toBe("");
  });
});

describe("080 — agrupar pedidos por día", () => {
  const ahora = new Date("2026-12-15T12:00:00Z");
  const pedidos = [
    pedido("ord_hoy_manana", "2026-12-15T09:40:00Z"),
    pedido("ord_antiguo", "2026-12-12T10:00:00Z"),
    pedido("ord_hoy_tarde", "2026-12-15T15:30:00Z"),
    pedido("ord_ayer", "2026-12-14T18:05:00Z"),
  ];

  it("agrupa Hoy, Ayer y la fecha larga del resto, de lo más reciente a lo más viejo", () => {
    const grupos = agruparPedidosPorDia(pedidos, ahora, "UTC");
    expect(grupos.map((g) => g.etiqueta)).toEqual([
      "Hoy",
      "Ayer",
      "12 dic",
    ]);
    expect(grupos.map((g) => g.pedidos.map((p) => p.id))).toEqual([
      ["ord_hoy_tarde", "ord_hoy_manana"],
      ["ord_ayer"],
      ["ord_antiguo"],
    ]);
  });

  it("dentro de cada grupo también manda lo más reciente", () => {
    const grupos = agruparPedidosPorDia(
      [
        pedido("ord_viejo", "2026-12-15T08:00:00Z"),
        pedido("ord_nuevo", "2026-12-15T10:00:00Z"),
        pedido("ord_medio", "2026-12-15T09:00:00Z"),
      ],
      ahora,
      "UTC"
    );
    expect(grupos).toHaveLength(1);
    expect(grupos[0]?.pedidos.map((p) => p.id)).toEqual([
      "ord_nuevo",
      "ord_medio",
      "ord_viejo",
    ]);
  });

  it("una lista vacía se queda vacía", () => {
    expect(agruparPedidosPorDia([], ahora, "UTC")).toEqual([]);
  });

  it("no muta la lista de entrada", () => {
    const original = [...pedidos];
    agruparPedidosPorDia(pedidos, ahora, "UTC");
    expect(pedidos).toEqual(original);
  });

  it("respeta la zona pedida al decidir el día", () => {
    // 03:00 UTC del día 15 todavía es el 14 en Ciudad de México.
    const grupos = agruparPedidosPorDia(
      [pedido("ord_medianoche", "2026-12-15T03:00:00Z")],
      ahora,
      "America/Mexico_City"
    );
    expect(grupos[0]?.etiqueta).toBe("Ayer");
  });
});

describe("080 — etiquetas de fecha y hora", () => {
  const ahora = new Date("2026-12-15T12:00:00Z");

  it("la hora sale en formato de 24 horas", () => {
    expect(horaDePedido("2026-12-15T09:40:00Z", "UTC")).toBe("09:40");
    expect(horaDePedido("2026-12-15T00:05:00Z", "UTC")).toBe("00:05");
  });

  it("el día en español lleva día, mes y año solo si no es el actual", () => {
    expect(diaDePedido("2026-12-12T10:00:00Z", ahora, "UTC")).toEqual({
      clave: "2026-12-12",
      etiqueta: "12 dic",
    });
    expect(diaDePedido("2026-12-12T10:00:00Z", new Date("2027-01-01T12:00:00Z"), "UTC").etiqueta).toBe("12 dic, 2026");
    expect(diaDePedido("2026-12-15T10:00:00Z", ahora, "UTC").etiqueta).toBe("Hoy");
    expect(diaDePedido("2026-12-14T10:00:00Z", ahora, "UTC").etiqueta).toBe("Ayer");
  });

  it("la fecha y hora juntas sirven para la tabla", () => {
    expect(fechaYHoraDePedido("2026-12-12T10:00:00Z", ahora, "UTC")).toBe(
      "12 dic · 10:00"
    );
    expect(fechaYHoraDePedido("2026-12-12T10:00:00Z", new Date("2027-01-01T12:00:00Z"), "UTC")).toBe(
      "12 dic, 2026 · 10:00"
    );
    expect(fechaYHoraDePedido("2026-12-15T09:40:00Z", ahora, "UTC")).toBe(
      "Hoy · 09:40"
    );
  });

  it("una fecha inválida no rompe la pantalla", () => {
    expect(horaDePedido("no-es-fecha", "UTC")).toBe("");
    expect(diaDePedido("no-es-fecha", ahora, "UTC")).toEqual({
      clave: "",
      etiqueta: "Sin fecha",
    });
    expect(fechaYHoraDePedido("no-es-fecha", ahora, "UTC")).toBe("Sin fecha");
  });
});
