import { describe, expect, it } from "vitest";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";

describe("inventario — edición de precio, IVA y mínimo", () => {
  it("acepta precio, IVA y mínimo por separado", () => {
    expect(articuloPatchSchema.safeParse({ priceMinor: 12_500 }).success).toBe(true);
    expect(articuloPatchSchema.safeParse({ minimumStock: 0 }).success).toBe(true);
    expect(articuloPatchSchema.safeParse({ taxRateBps: 1600 }).success).toBe(true);
  });

  it("quitar el IVA es enviar taxRateBps en null", () => {
    const r = articuloPatchSchema.safeParse({ taxRateBps: null });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.taxRateBps).toBeNull();
  });

  it("no deja cambiar la existencia por esta puerta (el SKU sí, desde 081 F3c)", () => {
    expect(articuloPatchSchema.safeParse({ stock: 99, minimumStock: 1 }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ sku: "CAB-12-100", priceMinor: 100 }).success).toBe(true);
  });

  it("rechaza un cuerpo vacío", () => {
    expect(articuloPatchSchema.safeParse({}).success).toBe(false);
  });

  it("rechaza importes y mínimos negativos, decimales o fuera de rango", () => {
    expect(articuloPatchSchema.safeParse({ priceMinor: -1 }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ priceMinor: 10.5 }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ minimumStock: -3 }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ minimumStock: 1.2 }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ taxRateBps: 10_001 }).success).toBe(false);
  });
});
