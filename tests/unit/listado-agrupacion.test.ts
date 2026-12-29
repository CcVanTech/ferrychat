import { describe, expect, it } from "vitest";
import {
  agruparPorDia,
  agruparPedidosPorDia,
  fechaCortaDePedido,
  fechaCortaRelativa,
} from "@/lib/pedidos-fechas";
import { claveVista, guardarVistaEn, leerVistaEn, type Almacen } from "@/lib/pedidos-vista";

/** 080 — Agrupación por día genérica (Pedidos usa createdAt; Inventario updatedAt). */

const ahora = new Date("2026-12-15T12:00:00Z");

describe("080 — agruparPorDia genérico", () => {
  const items = [
    { sku: "A", updatedAt: "2026-12-12T10:00:00Z" },
    { sku: "B", updatedAt: "2026-12-15T08:00:00Z" },
    { sku: "C", updatedAt: "2026-12-15T11:00:00Z" },
    { sku: "D", updatedAt: "no-es-fecha" },
  ];

  it("agrupa por el instante que diga el llamador, reciente primero y «Sin fecha» al final", () => {
    const grupos = agruparPorDia(items, (i) => i.updatedAt, ahora, "UTC");
    expect(grupos.map((g) => g.etiqueta)).toEqual(["Hoy", "12 dic", "Sin fecha"]);
    expect(grupos.map((g) => g.items.map((i) => i.sku))).toEqual([["C", "B"], ["A"], ["D"]]);
  });

  it("agruparPedidosPorDia sigue entregando `pedidos` (compatibilidad)", () => {
    const g = agruparPedidosPorDia([{ createdAt: "2026-12-15T09:00:00Z" }], ahora, "UTC");
    expect(g[0]?.pedidos).toHaveLength(1);
  });
});

describe("080 — fecha corta de la trazabilidad", () => {
  it("día + mes abreviado + hora en una sola línea", () => {
    expect(fechaCortaDePedido("2026-12-06T18:13:00Z", "UTC", ahora)).toBe("6 dic · 18:13");
    expect(fechaCortaDePedido("2026-01-31T00:05:00Z", "UTC", ahora)).toBe("31 ene · 00:05");
    expect(fechaCortaDePedido("2026-01-31T00:05:00Z", "UTC", new Date("2027-01-01T12:00:00Z"))).toBe("31 ene, 2026 · 00:05");
  });

  it("una fecha ilegible no rompe la fila", () => {
    expect(fechaCortaDePedido("no-es-fecha", "UTC")).toBe("");
    expect(fechaCortaRelativa("no-es-fecha", ahora, "UTC")).toBe("");
  });

  it("la variante relativa dice «Hoy»/«Ayer» y cae al día + mes abreviado", () => {
    expect(fechaCortaRelativa("2026-12-15T18:13:00Z", ahora, "UTC")).toBe("Hoy · 18:13");
    expect(fechaCortaRelativa("2026-12-14T18:13:00Z", ahora, "UTC")).toBe("Ayer · 18:13");
    expect(fechaCortaRelativa("2026-12-06T18:13:00Z", ahora, "UTC")).toBe("6 dic · 18:13");
  });
});

describe("080 — vista por pantalla", () => {
  const memoria = (): Almacen => {
    const d = new Map<string, string>();
    return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => void d.set(k, v) };
  };

  it("cada pantalla guarda la suya", () => {
    const a = memoria();
    guardarVistaEn(a, "tabla", claveVista("inventario"));
    expect(leerVistaEn(a, claveVista("inventario"))).toBe("tabla");
    expect(leerVistaEn(a, claveVista("pedidos"))).toBe("lista");
  });

  it("la clave de pedidos no cambia", () => {
    expect(claveVista("pedidos")).toBe("ferrychat.pedidos.vista");
  });
});
