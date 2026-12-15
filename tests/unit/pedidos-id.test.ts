import { describe, expect, it } from "vitest";
import { newOrderId } from "@/lib/db/ids";
import { normalizeOrderId } from "@/lib/pedidos";

/**
 * 080 — El ID de pedido se dicta por teléfono. Base32 Crockford (sin I, L, O,
 * U), 8 caracteres y prefijo `ord_`: 12 en total.
 */
const CROCKFORD = /^[0-9A-HJKMNP-TV-Z]+$/;

describe("080 — ID corto de pedido", () => {
  it("usa el prefijo `ord_`, 8 caracteres de base32 Crockford y 12 en total", () => {
    const id = newOrderId();
    expect(id.startsWith("ord_")).toBe(true);
    expect(id).toHaveLength(12);
    const cuerpo = id.slice("ord_".length);
    expect(cuerpo).toHaveLength(8);
    expect(cuerpo).toMatch(CROCKFORD);
  });

  it("no emite las letras ambiguas I, L, O, U", () => {
    for (let i = 0; i < 1000; i++) {
      const cuerpo = newOrderId().slice("ord_".length);
      expect(cuerpo).not.toMatch(/[ILOU]/);
    }
  });

  it("1.000 generaciones no colisionan", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newOrderId()));
    expect(ids.size).toBe(1000);
  });
});

describe("080 — normalización tolerante al tecleo", () => {
  it("convierte `ord_oi23l` en `ord_01231`", () => {
    expect(normalizeOrderId("ord_oi23l")).toBe("ord_01231");
  });

  it("no toca el prefijo `ord_` al corregir letras ambiguas", () => {
    expect(normalizeOrderId("ORD_OI23L")).toBe("ord_01231");
  });

  it("deja intacto un ID ya normalizado y recorta espacios", () => {
    expect(normalizeOrderId("  ord_7k3m9qx2  ")).toBe("ord_7k3m9qx2");
  });
});
