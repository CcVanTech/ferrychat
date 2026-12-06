import { describe, expect, it } from "vitest";
import { DEMOS } from "@/server/seed/demo";
import { ivaDe } from "@/lib/pedidos";
import type { EstadoPedido } from "@/lib/pedidos-transiciones";

/**
 * El seed es un fixture: si alguien edita un precio del catálogo, un chat o
 * un estado de pedido, estos guardarraíles avisan antes de correrlo contra una
 * base. No tocan la BD.
 */

const ESTADOS: EstadoPedido[] = ["borrador", "confirmado", "preparando", "entregado", "cancelado"];

function totalDeDemanda(demo: keyof typeof DEMOS) {
  const { inventario = [], pedidos = [] } = DEMOS[demo];
  const precio = new Map(inventario.map((a) => [a.sku, a.priceMinor]));
  const tasa = new Map(inventario.map((a) => [a.sku, a.taxRateBps]));
  return (phone: string) => {
    const pedido = pedidos.find((p) => p.phone === phone);
    if (!pedido) return null;
    return pedido.lines.reduce((suma, linea) => {
      const base = (precio.get(linea.sku) ?? 0) * linea.quantity;
      return suma + base + ivaDe(base, tasa.get(linea.sku) ?? null);
    }, 0);
  };
}

describe("seed demo — catálogo, movimientos y pedidos", () => {
  it("los SKUs del catálogo son únicos y con cantidades sensatas", () => {
    for (const demo of Object.values(DEMOS)) {
      const skus = (demo.inventario ?? []).map((a) => a.sku);
      expect(new Set(skus).size).toBe(skus.length);
      for (const articulo of demo.inventario ?? []) {
        expect(articulo.sku.trim()).toBe(articulo.sku);
        expect(articulo.priceMinor).toBeGreaterThanOrEqual(0);
        expect(Number.isSafeInteger(articulo.priceMinor)).toBe(true);
        expect(articulo.stock).toBeGreaterThanOrEqual(0);
        expect(articulo.minimumStock).toBeGreaterThanOrEqual(0);
        expect(articulo.taxRateBps === null || (articulo.taxRateBps >= 0 && articulo.taxRateBps <= 10_000)).toBe(
          true
        );
      }
    }
  });

  it("cada pedido cuelga de un contacto de la demo y usa SKUs existentes", () => {
    for (const demo of Object.values(DEMOS)) {
      const phones = new Set(demo.contactos.map((c) => c.phone));
      const skus = new Set((demo.inventario ?? []).map((a) => a.sku));
      for (const pedido of demo.pedidos ?? []) {
        expect(phones.has(pedido.phone), `contacto ${pedido.phone}`).toBe(true);
        expect(pedido.lines.length).toBeGreaterThan(0);
        for (const linea of pedido.lines) {
          expect(skus.has(linea.sku), `SKU ${linea.sku}`).toBe(true);
          expect(Number.isInteger(linea.quantity) && linea.quantity > 0).toBe(true);
        }
        expect(new Set(pedido.lines.map((l) => l.sku)).size).toBe(pedido.lines.length);
      }
    }
  });

  it("los pedidos van del más viejo al más nuevo y cubren los cinco estados", () => {
    const pedidos = DEMOS.ferreteria.pedidos ?? [];
    const horas = pedidos.map((p) => p.hoursAgo);
    expect([...horas].sort((a, b) => b - a)).toEqual(horas);
    expect(new Set(pedidos.map((p) => p.status))).toEqual(new Set(ESTADOS));
  });

  it("la existencia inicial cubre lo que descuentan los pedidos", () => {
    const { inventario = [], pedidos = [] } = DEMOS.ferreteria;
    const stock = new Map(inventario.map((a) => [a.sku, a.stock]));
    for (const pedido of pedidos) {
      if (pedido.status === "borrador") continue;
      for (const linea of pedido.lines) {
        stock.set(linea.sku, (stock.get(linea.sku) ?? 0) - linea.quantity);
      }
      if (pedido.status === "cancelado") {
        for (const linea of pedido.lines) {
          stock.set(linea.sku, (stock.get(linea.sku) ?? 0) + linea.quantity);
        }
      }
    }
    for (const [sku, existencias] of stock) {
      expect(existencias, `${sku} queda en ${existencias}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("cada ajuste manual referencia un SKU existente con delta y antigüedad válidos", () => {
    for (const demo of Object.values(DEMOS)) {
      const skus = new Set((demo.inventario ?? []).map((a) => a.sku));
      for (const ajuste of demo.ajustes ?? []) {
        expect(skus.has(ajuste.sku), `SKU ${ajuste.sku}`).toBe(true);
        expect(Number.isInteger(ajuste.delta), `delta de ${ajuste.sku}`).toBe(true);
        expect(ajuste.delta, `delta de ${ajuste.sku}`).not.toBe(0);
        expect(Number.isInteger(ajuste.daysAgo), `daysAgo de ${ajuste.sku}`).toBe(true);
        expect(ajuste.daysAgo, `daysAgo de ${ajuste.sku}`).toBeGreaterThan(0);
        expect(ajuste.reason.trim().length, `motivo de ${ajuste.sku}`).toBeGreaterThan(0);
      }
    }
  });

  it("los ajustes de cada SKU van del más viejo al más nuevo", () => {
    for (const demo of Object.values(DEMOS)) {
      const porSku = new Map<string, number[]>();
      for (const ajuste of demo.ajustes ?? []) {
        const dias = porSku.get(ajuste.sku) ?? [];
        dias.push(ajuste.daysAgo);
        porSku.set(ajuste.sku, dias);
      }
      for (const [sku, dias] of porSku) {
        expect([...dias].sort((a, b) => b - a), `SKU ${sku}`).toEqual(dias);
      }
    }
  });

  it("la existencia final (alta + ajustes + pedidos no cancelados) nunca es negativa", () => {
    const { inventario = [], ajustes = [], pedidos = [] } = DEMOS.ferreteria;
    const stock = new Map(inventario.map((a) => [a.sku, a.stock]));
    for (const ajuste of ajustes) {
      stock.set(ajuste.sku, (stock.get(ajuste.sku) ?? 0) + ajuste.delta);
    }
    for (const pedido of pedidos) {
      // Un borrador todavía no descuenta y un cancelado ya repuso lo suyo.
      if (pedido.status === "borrador" || pedido.status === "cancelado") continue;
      for (const linea of pedido.lines) {
        stock.set(linea.sku, (stock.get(linea.sku) ?? 0) - linea.quantity);
      }
    }
    for (const [sku, existencias] of stock) {
      expect(existencias, `${sku} queda en ${existencias}`).toBeGreaterThanOrEqual(0);
    }
    // CAB-12-100: 4 inicial + (2 − 1 + 1) = 6; su pedido (Ana) está cancelado.
    expect(stock.get("CAB-12-100")).toBe(6);
    // PIN-VIN-19: 6 inicial + (5 − 2) = 9; no tiene pedidos.
    expect(stock.get("PIN-VIN-19")).toBe(9);
  });

  it("los totales de los chats cuadran con lo que promete el agente", () => {
    const total = totalDeDemanda("ferreteria");
    // Lupita: 2 barnices ($520) + 8 lijas ($260) = $780.
    expect(total("5215612340003")).toBe(78_000);
    // Don Chuy: 5 cemento + 2 mortero + 1 alambre + 3 kg de clavo = $1,585.
    expect(total("5215612340008")).toBe(158_500);
    // Ana Sofía: rollo de cable ($1,890) + 10 contactos ($350) = $2,240.
    expect(total("5215612340005")).toBe(224_000);
  });
});
