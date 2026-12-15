import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MIN_RELECTURA_ACTIVOS_MS, MIN_RELECTURA_REPOSO_MS, cacheCatalogoPedidos, cachePedidosDe, debeReleerPorEvento,
} from "@/lib/cache-pedidos";

describe("debeReleerPorEvento", () => {
  const base = { habilitado: true, ultimaCarga: 1_000, hayEnCurso: true };
  it("sin PEDIDOS nunca relee", () => {
    expect(debeReleerPorEvento({ ...base, habilitado: false, ahora: 10_000_000 })).toBe(false);
  });
  it("sin lectura previa relee", () => {
    expect(debeReleerPorEvento({ ...base, ultimaCarga: null, ahora: 1_001 })).toBe(true);
  });
  it("con pedidos en curso, como máximo cada 15 s", () => {
    expect(debeReleerPorEvento({ ...base, ahora: 1_000 + MIN_RELECTURA_ACTIVOS_MS - 1 })).toBe(false);
    expect(debeReleerPorEvento({ ...base, ahora: 1_000 + MIN_RELECTURA_ACTIVOS_MS })).toBe(true);
  });
  it("en reposo, como máximo cada 60 s", () => {
    const e = { ...base, hayEnCurso: false };
    expect(debeReleerPorEvento({ ...e, ahora: 1_000 + MIN_RELECTURA_REPOSO_MS - 1 })).toBe(false);
    expect(debeReleerPorEvento({ ...e, ahora: 1_000 + MIN_RELECTURA_REPOSO_MS })).toBe(true);
  });
});

describe("cachés del panel de pedidos", () => {
  let llamadas: string[];
  beforeEach(() => {
    llamadas = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      llamadas.push(url);
      const cuerpo = url.startsWith("/api/inventory")
        ? { items: [{ id: "a", active: true }, { id: "b", active: false }] }
        : { orders: [], currency: "MXN" };
      return { ok: true, json: async () => cuerpo } as Response;
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); cacheCatalogoPedidos.invalidar(); });

  it("lecturas simultáneas del catálogo hacen UNA petición y solo guardan los activos", async () => {
    const [x, y] = await Promise.all([cacheCatalogoPedidos.obtener(), cacheCatalogoPedidos.obtener()]);
    expect(llamadas).toEqual(["/api/inventory"]);
    expect(x).toEqual([{ id: "a", active: true }]);
    expect(y).toBe(x);
    await cacheCatalogoPedidos.obtener();
    expect(llamadas).toHaveLength(1);
  });

  it("invalidar el catálogo (pedido cambiado) vuelve a pedir", async () => {
    await cacheCatalogoPedidos.obtener();
    cacheCatalogoPedidos.invalidar();
    await cacheCatalogoPedidos.obtener();
    expect(llamadas).toHaveLength(2);
  });

  it("la caché de pedidos es una por contacto y se invalida por separado", async () => {
    expect(cachePedidosDe("ct_1")).toBe(cachePedidosDe("ct_1"));
    expect(cachePedidosDe("ct_1")).not.toBe(cachePedidosDe("ct_2"));
    await cachePedidosDe("ct_1").obtener();
    await cachePedidosDe("ct_1").obtener();
    expect(llamadas).toEqual(["/api/orders?contactId=ct_1"]);
    cachePedidosDe("ct_1").invalidar();
    await cachePedidosDe("ct_1").obtener();
    expect(llamadas).toHaveLength(2);
  });
});
