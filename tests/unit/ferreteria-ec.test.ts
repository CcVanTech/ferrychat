import { describe, expect, it } from "vitest";
import { DEMOS, demoPorClave, fechaCivilDemo } from "@/server/seed/demo";
import { ivaDe } from "@/lib/pedidos";
import { estadoDeVentana } from "@/lib/promos-fechas";
import { ESTADOS_DE_ENVIO } from "@/lib/negocio-ajustes";
import {
  DEMO_CLAVES,
  DEMO_OPCIONES,
  DEMO_POR_DEFECTO,
  leerBodySeedDemo,
} from "@/lib/demos";

const demo = DEMOS["ferreteria-ec"];
const inventario = demo.inventario ?? [];
const pedidos = demo.pedidos ?? [];
const catalogo = new Map(inventario.map((a) => [a.sku, a]));

function totalPedido(phone: string): number {
  const pedido = pedidos.find((p) => p.phone === phone);
  expect(pedido, phone).toBeDefined();
  return pedido!.lines.reduce((s, l) => {
    const articulo = catalogo.get(l.sku)!;
    const base = articulo.priceMinor * l.quantity;
    return s + base + ivaDe(base, articulo.taxRateBps);
  }, 0);
}

describe("demo ferreteria-ec (Guayaquil, USD)", () => {
  it("está registrada y la CLI/ruta la resuelven", () => {
    expect(demo.clave).toBe("ferreteria-ec");
    expect(demoPorClave("Ferreteria-EC")).toBe(demo);
    expect(() => demoPorClave("x")).toThrow(/ferreteria-ec/);
  });

  it("mantiene los 14 contactos y etapas originales en USD", () => {
    expect(demo.org?.branding?.currency).toBe("USD");
    const original = DEMOS.ferreteria;
    expect(demo.contactos).toHaveLength(original.contactos.length);
    expect(demo.kb).toHaveLength(original.kb.length);
    expect(demo.ajustes).toHaveLength((original.ajustes ?? []).length);
    demo.contactos.forEach((c, i) => {
      expect(c.phone).toBe(`5939912300${String(i + 1).padStart(2, "0")}`);
      expect(c.stage).toBe(original.contactos[i]?.stage);
    });
    expect(new Set(pedidos.map((p) => p.status))).toEqual(new Set(original.pedidos?.map((p) => p.status)));
  });

  it("enriquece la ficha con origen, correo ficticio y direcciones de las tres ciudades", () => {
    expect(demo.contactos.every((c) => c.origin && c.email?.endsWith("@example.com") && c.direcciones?.length)).toBe(true);
    const direcciones = demo.contactos.flatMap((c) => c.direcciones ?? []);
    expect(direcciones).toHaveLength(15);
    expect(new Set(direcciones.map((d) => d.city))).toEqual(new Set(["Guayaquil", "Durán", "Samborondón"]));
  });

  it("cubre 30 artículos, dos niveles de familia, costo y los tres casos de IVA", () => {
    expect(inventario).toHaveLength(30);
    const familias = new Set(demo.familias?.map((f) => f.name));
    expect(familias.size).toBe(demo.familias?.length);
    const madres = new Set(demo.familias?.filter((f) => !f.madre).map((f) => f.name));
    for (const f of demo.familias ?? []) if (f.madre) expect(madres.has(f.madre)).toBe(true);
    for (const a of inventario) {
      expect(familias.has(a.familia!), a.sku).toBe(true);
      expect(a.descripcion && a.icon && a.categoria, a.sku).toBeTruthy();
      expect(a.costMinor, a.sku).toBeGreaterThan(0);
      expect(a.costMinor, a.sku).toBeLessThan(a.priceMinor);
    }
    expect(inventario.filter((a) => a.taxRateBps === 1500)).toHaveLength(19);
    expect(inventario.filter((a) => a.taxRateBps === 0)).toHaveLength(9);
    expect(inventario.filter((a) => a.taxRateBps === null)).toHaveLength(2);
    expect(inventario.some((a) => a.stock === 0 && a.reposicionEnDias !== undefined)).toBe(true);
  });

  it("programa días civiles en Guayaquil y tiene códigos vigentes y vencidos", () => {
    const instante = Date.parse("2030-01-01T03:00:00Z");
    const fecha = (d?: number) => fechaCivilDemo(instante, d, demo.zonaHoraria);
    expect([fecha(-1), fecha(0), fecha(1), fecha()]).toEqual(["2029-12-30", "2029-12-31", "2030-01-01", null]);
    expect(demo.promos?.map((p) => estadoDeVentana({
      validFrom: fecha(p.desdeDias), validTo: fecha(p.hastaDias), timeZone: demo.zonaHoraria!,
    }, new Date(instante)))).toEqual([null, null, "vencida"]);
    expect(demo.promos?.find((p) => p.code === "PINTURA15")?.familia).toBe("Pintura");
    expect(pedidos.filter((p) => p.promo)).toHaveLength(2);
  });

  it("reparte pedidos por estados de entrega y cobro y conserva las respuestas existentes", () => {
    expect(pedidos).toHaveLength(14);
    expect(new Set(pedidos.map((p) => p.entrega?.tipo))).toEqual(new Set(["domicilio", "retiro"]));
    const envios = pedidos.filter((p) => p.entrega?.tipo === "domicilio" && (p.status === "preparando" || p.status === "confirmado"));
    expect(new Set(envios.map((p) => p.entrega?.enCamino ? "en_camino" : "pendiente"))).toEqual(new Set(ESTADOS_DE_ENVIO));
    expect(pedidos.filter((p) => p.seguimientoEnDias !== undefined)).toHaveLength(3);
    expect(pedidos.filter((p) => p.devolucion && p.status === "cancelado")).toHaveLength(1);
    expect(pedidos.flatMap((p) => p.abonos ?? []).filter((a) => a.motivoAnulacion)).toHaveLength(1);
    expect(demo.quickReplies.map((r) => r.atajo)).toEqual(["hola", "horario", "envio", "pago", "direccion", "retiro", "garantia", "cotizacion"]);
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

  it("cubre las salidas y las reposiciones sin saldo negativo", () => {
    const stock = new Map(inventario.map((a) => [a.sku, a.stock]));
    for (const ajuste of demo.ajustes ?? []) stock.set(ajuste.sku, stock.get(ajuste.sku)! + ajuste.delta);
    const horas = pedidos.map((p) => p.hoursAgo);
    expect(horas).toEqual([...horas].sort((a, b) => b - a));
    for (const pedido of pedidos) {
      if (pedido.status === "borrador") continue;
      for (const l of pedido.lines) {
        const queda = stock.get(l.sku)! - l.quantity;
        expect(queda, `${pedido.phone}: ${l.sku}`).toBeGreaterThanOrEqual(0);
        if (pedido.status !== "cancelado") stock.set(l.sku, queda);
      }
    }
    expect(stock.get("CLAVO-3")).toBe(1);
    expect(stock.get("CAB-12-100")).toBe(6);
    expect(stock.get("CEM-BLA-25")).toBe(0);
  });

  it("los precios del catálogo son los de la hoja de precios", () => {
    const esperado: Record<string, number> = {
      "TAL-BOS-20": 8990, "CEM-50": 850, "MOR-50": 420, "ALA-REC": 550, "CLAVO-3": 140,
      "BAR-MAR-1": 950, "LIJ-MAD": 120, "PIN-LAT-19": 6200, "IMP-ACR-19": 8500,
      "CAB-12-100": 7800, "CON-DOB": 220,
    };
    expect(Object.fromEntries(Object.keys(esperado).map((sku) => [sku, catalogo.get(sku)?.priceMinor]))).toEqual(esperado);
    for (const [sku, bruto] of [["TAL-DEW-20", 25900], ["BRO-MIX-30", 1950], ["VAR-10-T", 87000]] as const) {
      const articulo = catalogo.get(sku)!;
      expect(articulo.priceMinor + ivaDe(articulo.priceMinor, articulo.taxRateBps)).toBe(bruto);
    }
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
