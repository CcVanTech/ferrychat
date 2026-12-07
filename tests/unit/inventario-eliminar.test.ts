import { describe, expect, it } from "vitest";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";
import { tieneHistorial } from "@/server/orders/articulo-historial";

describe("inventario — desactivar artículo por PATCH", () => {
  it("acepta active como booleano, solo o junto a otros campos", () => {
    expect(articuloPatchSchema.safeParse({ active: false }).success).toBe(true);
    expect(articuloPatchSchema.safeParse({ active: true }).success).toBe(true);
    expect(articuloPatchSchema.safeParse({ active: false, minimumStock: 2 }).success).toBe(true);
  });

  it("rechaza active que no sea booleano", () => {
    expect(articuloPatchSchema.safeParse({ active: "no" }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ active: 0 }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ active: null }).success).toBe(false);
  });

  it("sigue sin dejar cambiar la existencia, aunque venga junto a active", () => {
    expect(articuloPatchSchema.safeParse({ active: false, stock: 0 }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ stock: 3 }).success).toBe(false);
  });

  it("un cuerpo con solo campos indefinidos no cuenta como cambio", () => {
    expect(articuloPatchSchema.safeParse({ active: undefined }).success).toBe(false);
  });
});

describe("inventario — borrado con historial", () => {
  it("sin movimientos ni líneas de pedido se puede borrar", () => {
    expect(tieneHistorial({ movimientos: false, lineas: false })).toBe(false);
  });

  it("con movimientos o con líneas de pedido tiene historial", () => {
    expect(tieneHistorial({ movimientos: true, lineas: false })).toBe(true);
    expect(tieneHistorial({ movimientos: false, lineas: true })).toBe(true);
    expect(tieneHistorial({ movimientos: true, lineas: true })).toBe(true);
  });
});
