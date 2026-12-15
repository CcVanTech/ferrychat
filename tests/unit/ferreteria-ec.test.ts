import { describe, expect, it } from "vitest";
import { DEMOS, demoPorClave } from "@/server/seed/demo";
import {
  DEMO_CLAVES,
  DEMO_OPCIONES,
  DEMO_POR_DEFECTO,
  leerBodySeedDemo,
} from "@/lib/demos";

const demo = DEMOS["ferreteria-ec"];
const inventario = demo.inventario ?? [];
const pedidos = demo.pedidos ?? [];
const precio = new Map(inventario.map((a) => [a.sku, a.priceMinor]));

function totalPedido(phone: string): number {
  const pedido = pedidos.find((p) => p.phone === phone);
  expect(pedido, phone).toBeDefined();
  return pedido!.lines.reduce((s, l) => s + (precio.get(l.sku) ?? 0) * l.quantity, 0);
}

describe("demo ferreteria-ec (Guayaquil, USD)", () => {
  it("está registrada y la CLI/ruta la resuelven", () => {
    expect(demo.clave).toBe("ferreteria-ec");
    expect(demoPorClave("Ferreteria-EC")).toBe(demo);
    expect(() => demoPorClave("x")).toThrow(/ferreteria-ec/);
  });

  it("usa USD, teléfonos +593 únicos y la misma estructura que la ferretería de México", () => {
    expect(demo.org?.branding?.currency).toBe("USD");
    const original = DEMOS.ferreteria;
    expect(demo.contactos).toHaveLength(original.contactos.length);
    expect(pedidos).toHaveLength((original.pedidos ?? []).length);
    expect(inventario).toHaveLength((original.inventario ?? []).length);
    expect(demo.kb).toHaveLength(original.kb.length);
    expect(demo.ajustes).toHaveLength((original.ajustes ?? []).length);
    demo.contactos.forEach((c, i) => {
      expect(c.phone).toBe(`5939912300${String(i + 1).padStart(2, "0")}`);
      expect(c.stage).toBe(original.contactos[i]?.stage);
    });
    expect(pedidos.map((p) => p.status)).toEqual((original.pedidos ?? []).map((p) => p.status));
  });

  it("no contiene rastro de México", () => {
    const prohibidos = [
      "MXN", "México", "Mexico", "Toluca", "Naucalpan", "Metepec", "SPEI", "RFC", "colonia",
      "Truper", "Pretul", "Volteck", "Comex", "Berel", "azotea", "cubeta", "bulto", "vinílica",
      "vinilica", "mayoreo", "ticket", "rateros", "Lupita", "Paty", "Chuy",
    ];
    const texto = JSON.stringify(demo);
    for (const palabra of prohibidos) {
      expect(texto.toLowerCase().includes(palabra.toLowerCase()), palabra).toBe(false);
    }
  });

  it("todo SKU de los pedidos y ajustes existe en el inventario", () => {
    const skus = new Set(inventario.map((a) => a.sku));
    for (const p of pedidos) for (const l of p.lines) expect(skus.has(l.sku), l.sku).toBe(true);
    for (const a of demo.ajustes ?? []) expect(skus.has(a.sku), a.sku).toBe(true);
    expect(skus.has("TAL-BOS-20")).toBe(true);
  });

  it("los precios del catálogo son los de la hoja de precios", () => {
    const esperado: Record<string, number> = {
      "TAL-BOS-20": 8990, "CEM-50": 850, "MOR-50": 420, "ALA-REC": 550, "CLAVO-3": 140,
      "BAR-MAR-1": 950, "LIJ-MAD": 120, "PIN-LAT-19": 6200, "IMP-ACR-19": 8500,
      "CAB-12-100": 7800, "CON-DOB": 220,
    };
    expect(Object.fromEntries(precio)).toEqual(esperado);
  });

  it("los totales de los pedidos cuadran con precio × cantidad y con lo que dicen los chats", () => {
    // Don Segundo: 5×8.50 + 2×4.20 + 5.50 + 3×1.40 = 60.60
    expect(totalPedido("593991230008")).toBe(6060);
    // Gaby: 2×9.50 + 8×1.20 = 28.60
    expect(totalPedido("593991230003")).toBe(2860);
    // Ana Sofía: 78.00 + 10×2.20 = 100.00
    expect(totalPedido("593991230005")).toBe(10000);
    // Carlos: 15×8.50 = 127.50 = 15×8.10 por mayor + 6.00 de flete a Durán
    expect(totalPedido("593991230002")).toBe(12750);
    expect(15 * 810 + 600).toBe(12750);
    // Ing. Salas: 4×4.20 + 3×62.00 = 202.80 (y el monto del trato del chat)
    expect(totalPedido("593991230009")).toBe(20280);
    expect(demo.contactos.find((c) => c.phone === "593991230009")?.amountMinor).toBe(20280);
    // Doña Rosa: 2×85.00 = 170.00
    expect(totalPedido("593991230012")).toBe(17000);
    // María: taladro Bosch 89.90
    expect(totalPedido("593991230001")).toBe(8990);
  });

  it("los totales escritos en los mensajes aparecen tal cual en el hilo", () => {
    const hilo = (phone: string) =>
      demo.contactos.find((c) => c.phone === phone)!.thread.map((m) => m.text).join(" ");
    expect(hilo("593991230008")).toContain("$60.60");
    expect(hilo("593991230003")).toContain("$28.60");
    expect(hilo("593991230005")).toContain("$100.00");
    expect(hilo("593991230002")).toContain("$127.50");
    expect(hilo("593991230012")).toContain("$170.00");
  });

  it("los precios del texto no llevan sufijo de moneda y mantienen el hueco de garantías", () => {
    expect(JSON.stringify(demo)).not.toMatch(/\$\s?\d[\d.,]*\s?(USD|dólares)/);
    const kb = JSON.stringify(demo.kb).toLowerCase();
    expect(kb).not.toContain("garant");
    expect(kb).not.toContain("devoluci");
    expect(demo.casos.some((c) => c.persona === "fuera_de_kb" && c.veredicto === "rojo")).toBe(true);
  });
});

describe("selector de demos (bandeja vacía)", () => {
  it("las opciones y la validación cubren exactamente las demos del seed", () => {
    expect([...DEMO_CLAVES].sort()).toEqual(Object.keys(DEMOS).sort());
    expect(DEMO_OPCIONES.map((o) => o.clave)).toEqual([...DEMO_CLAVES]);
    for (const o of DEMO_OPCIONES) expect(o.etiqueta.length).toBeGreaterThan(0);
  });

  it("el body es opcional y por defecto carga la ferretería", () => {
    expect(leerBodySeedDemo("")).toEqual({ ok: true, data: { cliente: DEMO_POR_DEFECTO } });
    expect(leerBodySeedDemo("{}")).toEqual({ ok: true, data: { cliente: "ferreteria" } });
    expect(leerBodySeedDemo('{"cliente":"ferreteria-ec"}')).toEqual({
      ok: true,
      data: { cliente: "ferreteria-ec" },
    });
  });

  it("rechaza JSON roto, claves desconocidas y demos que no existen", () => {
    expect(leerBodySeedDemo("{")).toMatchObject({ ok: false, error: "json_invalido" });
    expect(leerBodySeedDemo('{"cliente":"panaderia"}').ok).toBe(false);
    expect(leerBodySeedDemo('{"otro":1}').ok).toBe(false);
  });
});
