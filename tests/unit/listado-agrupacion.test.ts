import { describe, expect, it } from "vitest";
import { agruparPorDia, agruparPedidosPorDia } from "@/lib/pedidos-fechas";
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
    expect(grupos.map((g) => g.etiqueta)).toEqual(["Hoy", "12 de diciembre de 2026", "Sin fecha"]);
    expect(grupos.map((g) => g.items.map((i) => i.sku))).toEqual([["C", "B"], ["A"], ["D"]]);
  });

  it("agruparPedidosPorDia sigue entregando `pedidos` (compatibilidad)", () => {
    const g = agruparPedidosPorDia([{ createdAt: "2026-12-15T09:00:00Z" }], ahora, "UTC");
    expect(g[0]?.pedidos).toHaveLength(1);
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
