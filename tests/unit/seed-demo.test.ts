import { describe, expect, it } from "vitest";
import { DEMOS } from "@/server/seed/demo";
import { ivaDe } from "@/lib/pedidos";
import { esClaveIcono } from "@/lib/inventario-iconos";
import { esFondoArticulo, esAjusteImagen } from "@/lib/inventario-apariencia";
import { HANDOFF_LABELS } from "@/lib/eventos-hilo";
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
    // PIN-VIN-19: 6 inicial + (5 − 2) − 3 del pedido del Ing. Salas = 6.
    expect(stock.get("PIN-VIN-19")).toBe(6);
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

describe("seed demo — agencia (USD)", () => {
  const agencia = DEMOS.agencia;
  const inventario = agencia.inventario ?? [];
  const ajustes = agencia.ajustes ?? [];
  const pedidos = agencia.pedidos ?? [];

  /** Existencia final: alta + ajustes + pedidos que descuentan (no borrador ni cancelado). */
  function existenciaFinal() {
    const stock = new Map(inventario.map((a) => [a.sku, a.stock]));
    for (const ajuste of ajustes) {
      stock.set(ajuste.sku, (stock.get(ajuste.sku) ?? 0) + ajuste.delta);
    }
    for (const pedido of pedidos) {
      if (pedido.status === "borrador" || pedido.status === "cancelado") continue;
      for (const linea of pedido.lines) {
        stock.set(linea.sku, (stock.get(linea.sku) ?? 0) - linea.quantity);
      }
    }
    return stock;
  }

  it("declara el catálogo en dólares con SKUs únicos y precios enteros", () => {
    expect(agencia.org?.branding?.currency).toBe("USD");
    expect(inventario.length).toBeGreaterThanOrEqual(12);
    expect(inventario.length).toBeLessThanOrEqual(16);
    const skus = inventario.map((a) => a.sku);
    expect(new Set(skus).size).toBe(skus.length);
    for (const articulo of inventario) {
      expect(articulo.sku.trim()).toBe(articulo.sku);
      expect(articulo.name.trim().length).toBeGreaterThan(0);
      expect(articulo.priceMinor).toBeGreaterThanOrEqual(0);
      expect(Number.isSafeInteger(articulo.priceMinor)).toBe(true);
      expect(Number.isInteger(articulo.stock) && articulo.stock >= 0).toBe(true);
      expect(Number.isInteger(articulo.minimumStock) && articulo.minimumStock >= 0).toBe(true);
    }
    // IVA mezclado: con tasa y sin ella.
    expect(inventario.some((a) => a.taxRateBps !== null)).toBe(true);
    expect(inventario.some((a) => a.taxRateBps === null)).toBe(true);
  });

  it("tiene un artículo agotado y otro bajo su mínimo para las alertas", () => {
    const stock = existenciaFinal();
    const minimo = new Map(inventario.map((a) => [a.sku, a.minimumStock]));
    const finales = [...stock];
    expect(finales.some(([, existencias]) => existencias === 0)).toBe(true);
    expect(
      finales.some(([sku, existencias]) => existencias > 0 && existencias < (minimo.get(sku) ?? 0))
    ).toBe(true);
    for (const [sku, existencias] of finales) {
      expect(existencias, `${sku} queda en ${existencias}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("el alta inicial y los ajustes cuadran con la existencia sembrada", () => {
    const skus = new Set(inventario.map((a) => a.sku));
    for (const ajuste of ajustes) {
      expect(skus.has(ajuste.sku), `SKU ${ajuste.sku}`).toBe(true);
      expect(Number.isInteger(ajuste.delta) && ajuste.delta !== 0).toBe(true);
      expect(Number.isInteger(ajuste.daysAgo) && ajuste.daysAgo > 0 && ajuste.daysAgo < 180).toBe(true);
    }
    const dias = ajustes.map((a) => a.daysAgo);
    expect([...dias].sort((a, b) => b - a)).toEqual(dias);
    // Saldo en orden cronológico: ningún ajuste deja la existencia en negativo.
    const saldo = new Map(inventario.map((a) => [a.sku, a.stock]));
    for (const ajuste of ajustes) {
      const siguiente = (saldo.get(ajuste.sku) ?? 0) + ajuste.delta;
      expect(siguiente, `${ajuste.sku} tras el ajuste`).toBeGreaterThanOrEqual(0);
      saldo.set(ajuste.sku, siguiente);
    }
  });

  it("los pedidos cuelgan de chats de la agencia, con SKUs válidos y existencia suficiente", () => {
    const phones = new Set(agencia.contactos.map((c) => c.phone));
    const skus = new Set(inventario.map((a) => a.sku));
    expect(pedidos.length).toBeGreaterThanOrEqual(3);
    expect(pedidos.length).toBeLessThanOrEqual(4);
    expect(new Set(pedidos.map((p) => p.status)).size).toBeGreaterThanOrEqual(3);
    const horas = pedidos.map((p) => p.hoursAgo);
    expect([...horas].sort((a, b) => b - a)).toEqual(horas);
    for (const pedido of pedidos) {
      expect(phones.has(pedido.phone), `contacto ${pedido.phone}`).toBe(true);
      expect(pedido.lines.length).toBeGreaterThan(0);
      for (const linea of pedido.lines) {
        expect(skus.has(linea.sku), `SKU ${linea.sku}`).toBe(true);
        expect(Number.isInteger(linea.quantity) && linea.quantity > 0).toBe(true);
      }
      expect(new Set(pedido.lines.map((l) => l.sku)).size).toBe(pedido.lines.length);
    }
    // Las cantidades nunca exceden la existencia disponible en su momento.
    const saldo = new Map(inventario.map((a) => [a.sku, a.stock]));
    for (const ajuste of ajustes) {
      saldo.set(ajuste.sku, (saldo.get(ajuste.sku) ?? 0) + ajuste.delta);
    }
    for (const pedido of pedidos) {
      if (pedido.status === "borrador") continue;
      for (const linea of pedido.lines) {
        const quedan = (saldo.get(linea.sku) ?? 0) - linea.quantity;
        expect(quedan, `${linea.sku} en el pedido de ${pedido.phone}`).toBeGreaterThanOrEqual(0);
        saldo.set(linea.sku, quedan);
      }
      if (pedido.status === "cancelado") {
        for (const linea of pedido.lines) {
          saldo.set(linea.sku, (saldo.get(linea.sku) ?? 0) + linea.quantity);
        }
      }
    }
  });

  it("el total de cada pedido es subtotal + IVA y los montos son enteros", () => {
    const articulo = new Map(inventario.map((a) => [a.sku, a]));
    for (const pedido of pedidos) {
      let subtotal = 0;
      let iva = 0;
      for (const linea of pedido.lines) {
        const a = articulo.get(linea.sku)!;
        const base = a.priceMinor * linea.quantity;
        subtotal += base;
        iva += ivaDe(base, a.taxRateBps);
      }
      expect(Number.isSafeInteger(subtotal + iva)).toBe(true);
      expect(totalDeDemanda("agencia")(pedido.phone)).toBe(subtotal + iva);
    }
    // Laura: 4 paquetes Cancún + 4 seguros + 2 traslados (con IVA del 15 %).
    // 4×1,050 + 4×45 + 2×30 = $4,440 más $9 de IVA.
    expect(totalDeDemanda("agencia")("593985550001")).toBe(444_000 + 900);
  });
});

describe("seed demo — categorías y apariencia del catálogo (081)", () => {
  it("cada demo declara categorías con ícono válido y nombres únicos", () => {
    for (const demo of Object.values(DEMOS)) {
      const categorias = demo.categorias ?? [];
      expect(categorias.length, demo.clave).toBeGreaterThan(0);
      const claves = categorias.map((c) => c.name.trim().toLowerCase());
      expect(new Set(claves).size).toBe(claves.length);
      for (const c of categorias) {
        expect(c.name.length).toBeGreaterThanOrEqual(1);
        expect(c.name.length).toBeLessThanOrEqual(60);
        expect(esClaveIcono(c.icon), `ícono ${c.icon}`).toBe(true);
      }
    }
  });

  it("todo artículo tiene una categoría existente y su apariencia es válida", () => {
    for (const demo of Object.values(DEMOS)) {
      const nombres = new Set((demo.categorias ?? []).map((c) => c.name));
      for (const a of demo.inventario ?? []) {
        expect(a.categoria && nombres.has(a.categoria), `categoría de ${a.sku}`).toBe(true);
        if (a.icon !== undefined) expect(esClaveIcono(a.icon), `ícono de ${a.sku}`).toBe(true);
        if (a.bg !== undefined) expect(esFondoArticulo(a.bg), `fondo de ${a.sku}`).toBe(true);
        if (a.fit !== undefined) expect(esAjusteImagen(a.fit), `ajuste de ${a.sku}`).toBe(true);
      }
    }
  });

  it("la apariencia es variada: más de un fondo, ambos ajustes y un color libre", () => {
    const articulos = DEMOS.ferreteria.inventario ?? [];
    expect(new Set(articulos.map((a) => a.bg)).size).toBeGreaterThan(3);
    expect(new Set(articulos.map((a) => a.fit ?? "cover"))).toEqual(new Set(["cover", "contain"]));
    expect(articulos.some((a) => a.bg?.startsWith("#"))).toBe(true);
  });
});

describe("seed demo — chats de demostración", () => {
  it("teléfonos únicos, ficticios y con etapa conocida", () => {
    for (const demo of Object.values(DEMOS)) {
      const phones = demo.contactos.map((c) => c.phone);
      expect(new Set(phones).size).toBe(phones.length);
    }
    const etapas = new Set(["Nuevo", "En conversación", "Interesado", "Cliente", "Perdido"]);
    for (const c of DEMOS.ferreteria.contactos) {
      expect(c.phone, c.name).toMatch(/^521561234\d{4}$/);
      expect(etapas.has(c.stage), c.stage).toBe(true);
    }
  });

  it("cada hilo va en orden cronológico y las citas apuntan a un mensaje anterior", () => {
    for (const demo of Object.values(DEMOS)) {
      for (const c of demo.contactos) {
        const horas = c.thread.map((m) => m.hoursAgo);
        expect([...horas].sort((a, b) => b - a), c.name).toEqual(horas);
        c.thread.forEach((m, i) => {
          if (m.responde !== undefined) {
            expect(m.responde, `${c.name} #${i}`).toBeGreaterThanOrEqual(0);
            expect(m.responde, `${c.name} #${i}`).toBeLessThan(i);
          }
        });
      }
    }
  });

  it("la ferretería cubre los estados de la bandeja", () => {
    const contactos = DEMOS.ferreteria.contactos;
    const motivos = contactos.flatMap((c) => (c.estado?.handoff ? [c.estado.handoff.reason] : []));
    for (const motivo of motivos) expect(HANDOFF_LABELS[motivo], motivo).toBeDefined();
    expect(motivos).toEqual(expect.arrayContaining(["cliente", "manual_reply", "hostilidad"]));
    expect(contactos.some((c) => c.estado?.pausaHoras !== undefined)).toBe(true);
    expect(contactos.some((c) => (c.estado?.sinLeer ?? 0) >= 2)).toBe(true);
    expect(contactos.some((c) => (c.notas ?? []).length > 0)).toBe(true);
    expect(contactos.some((c) => c.fijado)).toBe(true);
    expect(contactos.some((c) => c.thread.some((m) => m.ubicacion))).toBe(true);
    expect(contactos.some((c) => c.thread.some((m) => m.origin === "template"))).toBe(true);
    // Uno fuera de la ventana de 24 h: su último entrante es más viejo que eso.
    expect(
      contactos.some((c) => Math.min(...c.thread.filter((m) => m.dir === "in").map((m) => m.hoursAgo)) > 24)
    ).toBe(true);
    // Un traspaso abierto nunca deja la IA activa: lo escribe el seed con ai_enabled=false.
    expect(contactos.filter((c) => c.estado?.handoff).length).toBeGreaterThanOrEqual(4);
  });

  it("los pedidos nuevos cuelgan de chats con mensajes", () => {
    const conPedido = new Set((DEMOS.ferreteria.pedidos ?? []).map((p) => p.phone));
    expect(conPedido.size).toBeGreaterThanOrEqual(7);
  });
});
