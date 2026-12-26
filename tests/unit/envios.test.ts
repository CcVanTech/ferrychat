import { describe, expect, it } from "vitest";
import {
  CLAVE_SELECCION_ENVIOS, agruparPorDia, badgeDeImpresion, cambioDeEnvioSchema, consumirSeleccionEnvios, enlacesDeContacto,
  destinoDeVuelta, diaDeDespacho, esEnvioElegible, etiquetaDeImpresion, guardarSeleccionEnvios, leerSeleccionEnvios,
  hrefEtiquetaDePedido, limpiarSeleccionEnvios, origenDeVuelta, pedidoDeVuelta, pestanaDeVuelta, origenDelDia, textoDeDespacho, tituloDeDia, type AlmacenDeSeleccion,
} from "@/lib/envios";
import { appNavGroups, settingsSections } from "@/lib/nav";

const p = (id: string, shipDate: string | null, deliveryDate: string | null) => ({ id, shipDate, deliveryDate });

describe("Envíos: qué se despacha", () => {
  it("solo domicilio en Confirmado o Preparando", () => {
    expect(esEnvioElegible({ status: "confirmado", deliveryType: "domicilio" })).toBe(true);
    expect(esEnvioElegible({ status: "preparando", deliveryType: "domicilio" })).toBe(true);
    for (const status of ["borrador", "entregado", "cancelado"]) {
      expect(esEnvioElegible({ status, deliveryType: "domicilio" })).toBe(false);
    }
    expect(esEnvioElegible({ status: "confirmado", deliveryType: "retiro" })).toBe(false);
  });
});

describe("Envíos: día de despacho = ship_date ?? delivery_date ?? sin fecha", () => {
  it("prefiere la fecha de despacho fijada", () => {
    expect(diaDeDespacho({ shipDate: "2026-12-22", deliveryDate: "2026-12-24" })).toBe("2026-12-22");
    expect(origenDelDia({ shipDate: "2026-12-22", deliveryDate: "2026-12-24" })).toBe("despacho");
  });
  it("cae a la fecha de entrega y luego a nada", () => {
    expect(diaDeDespacho({ shipDate: null, deliveryDate: "2026-12-24" })).toBe("2026-12-24");
    expect(origenDelDia({ shipDate: null, deliveryDate: "2026-12-24" })).toBe("entrega");
    expect(diaDeDespacho({ shipDate: null, deliveryDate: null })).toBeNull();
    expect(origenDelDia({})).toBeNull();
  });
  it("agrupa por día ascendente, «Sin fecha» al final y conserva el orden dentro del día", () => {
    const grupos = agruparPorDia([
      p("a", null, null), p("b", "2026-12-23", null), p("c", null, "2026-12-21"),
      p("d", "2026-12-21", "2026-12-30"), p("e", null, null), p("f", null, "2026-12-23"),
    ]);
    expect(grupos.map((g) => g.dia)).toEqual(["2026-12-21", "2026-12-23", null]);
    expect(grupos.map((g) => g.pedidos.map((x) => x.id))).toEqual([["c", "d"], ["b", "f"], ["a", "e"]]);
  });
  it("sin pedidos no hay grupos", () => expect(agruparPorDia([])).toEqual([]));
  it("un pedido con ship_date cuenta en SU día aunque la entrega pactada sea otra", () => {
    expect(agruparPorDia([p("x", "2026-12-22", "2026-12-25")]).map((g) => g.dia)).toEqual(["2026-12-22"]);
  });
});

describe("Envíos: título del grupo", () => {
  const ahora = new Date(2026, 11, 21, 10);
  it("Hoy, Mañana, otra fecha y sin fecha", () => {
    expect(tituloDeDia("2026-12-21", ahora)).toBe("Hoy · lunes 21 dic");
    expect(tituloDeDia("2026-12-22", ahora)).toBe("Mañana · martes 22 dic");
    expect(tituloDeDia("2026-12-25", ahora)).toBe("viernes 25 dic");
    expect(tituloDeDia(null, ahora)).toBe("Sin fecha");
  });
});

describe("Envíos: cambio en bloque (esquema)", () => {
  it("exige al menos una de las dos llaves y admite null para borrar la fecha", () => {
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"] }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipDate: null }).success).toBe(true);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipmentState: "en_camino" }).success).toBe(true);
  });
  it("rechaza estados, fechas y listas inválidos", () => {
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipmentState: "entregado" }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipDate: "2026-02-30" }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: [], shipDate: null }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a", "a"], shipDate: null }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: ["a"], shipDate: null, status: "entregado" }).success).toBe(false);
    expect(cambioDeEnvioSchema.safeParse({ orderIds: Array.from({ length: 101 }, (_, i) => `o${i}`), shipDate: null }).success).toBe(false);
  });
});

describe("Envíos: pie de tarjeta", () => {
  it("muestra el día de despacho fijado o el de entrega, y avisa cuando toma la entrega", () => {
    expect(textoDeDespacho({ shipDate: "2026-12-22", deliveryDate: "2026-12-24" })).toBe("Despacho: 22 dic");
    expect(textoDeDespacho({ shipDate: null, deliveryDate: "2026-12-24" })).toBe("Despacho: 24 dic · toma la fecha de entrega");
    expect(textoDeDespacho({ shipDate: null, deliveryDate: null })).toBe("Despacho: sin fecha");
    expect(textoDeDespacho({ shipDate: "2026-02-30", deliveryDate: null })).toBe("Despacho: sin fecha");
  });
});

describe("Envíos: contador del botón Imprimir", () => {
  it("0 y 1–9 en círculo; 10 o más en cápsula", () => {
    expect(badgeDeImpresion(0)).toEqual({ texto: "0", forma: "circulo" });
    for (const n of [1, 9]) expect(badgeDeImpresion(n)).toEqual({ texto: String(n), forma: "circulo" });
    for (const n of [10, 12, 100]) expect(badgeDeImpresion(n)).toEqual({ texto: String(n), forma: "capsula" });
  });
  it("entradas raras se leen como 0 sin lanzar", () => {
    for (const n of [-3, Number.NaN, Number.POSITIVE_INFINITY]) expect(badgeDeImpresion(n)).toEqual({ texto: "0", forma: "circulo" });
    expect(badgeDeImpresion(3.9)).toEqual({ texto: "3", forma: "circulo" });
  });
  it("el nombre accesible es contextual y singular/plural correcto", () => {
    expect(etiquetaDeImpresion(0)).toBe("Imprimir etiquetas: ningún pedido seleccionado");
    expect(etiquetaDeImpresion(1)).toBe("Imprimir etiquetas: 1 pedido seleccionado");
    expect(etiquetaDeImpresion(3)).toBe("Imprimir etiquetas: 3 pedidos seleccionados");
  });
});

describe("Envíos: regreso desde etiquetas (allowlist de volver)", () => {
  it("solo acepta orígenes de la allowlist", () => {
    expect(origenDeVuelta("envios")).toBe("envios");
    for (const valor of [undefined, null, "", "pedidos", "Envios", "envios/../otro", "envios,predios", 5, ["envios"]]) {
      expect(origenDeVuelta(valor)).toBeNull();
    }
  });
  it("destino por defecto: Pedidos; con origen Envíos: la pestaña Envíos", () => {
    expect(destinoDeVuelta(null)).toEqual({ href: "/orders", etiqueta: "Volver a Pedidos" });
    expect(destinoDeVuelta(origenDeVuelta("otro"))).toEqual({ href: "/orders", etiqueta: "Volver a Pedidos" });
    expect(destinoDeVuelta("envios")).toEqual({ href: "/orders?vista=envios", etiqueta: "Volver a Envíos" });
  });
  it("origen «pedido»: reabre ese pedido en su pestaña", () => {
    expect(origenDeVuelta("pedido")).toBe("pedido");
    expect(destinoDeVuelta("pedido", "ord_AB12CD34", "entrega")).toEqual({ href: "/orders?pedido=ord_AB12CD34&tab=entrega", etiqueta: "Volver al pedido" });
    expect(destinoDeVuelta("pedido", "ord_AB12CD34", "cobro").href).toBe("/orders?pedido=ord_AB12CD34&tab=cobro");
    expect(destinoDeVuelta("pedido", "ord_AB12CD34", undefined).href).toBe("/orders?pedido=ord_AB12CD34&tab=pedido");
    expect(destinoDeVuelta("envios", "ord_AB12CD34", "entrega").href).toBe("/orders?vista=envios");
  });
  it("ids y pestañas inválidos caen al destino por defecto o a «pedido»", () => {
    const porDefecto = { href: "/orders", etiqueta: "Volver a Pedidos" };
    for (const id of [undefined, null, "", "ord_", "ord_ab", "//evil.com", "javascript:alert(1)", "https://evil.com", "ord_AB12CD34&x=1", "ord_AB12CD34/../x", "ord_AB12CD34\n", ["ord_AB12CD34"], 7]) {
      expect(destinoDeVuelta("pedido", id, "entrega")).toEqual(porDefecto);
      expect(pedidoDeVuelta(id)).toBeNull();
    }
    for (const tab of [undefined, "", "Entrega", "//evil.com", "entrega&x=1", "otra", ["entrega"], 3]) {
      expect(pestanaDeVuelta(tab)).toBeNull();
      expect(destinoDeVuelta("pedido", "ord_AB12CD34", tab).href).toBe("/orders?pedido=ord_AB12CD34&tab=pedido");
    }
    expect(destinoDeVuelta(null, "ord_AB12CD34", "entrega")).toEqual(porDefecto);
  });
  it("hrefEtiquetaDePedido lleva el retorno al pedido y la pestaña", () => {
    expect(hrefEtiquetaDePedido("ord_AB12CD34", "entrega")).toBe("/imprimir/etiquetas?ids=ord_AB12CD34&volver=pedido&pedido=ord_AB12CD34&tab=entrega");
    expect(hrefEtiquetaDePedido("ord_AB12CD34", null)).toContain("&tab=pedido");
    expect(hrefEtiquetaDePedido("raro/id")).toBe("/imprimir/etiquetas?ids=raro%2Fid");
  });
});

describe("Envíos: selección en sessionStorage", () => {
  function almacenFalso(inicial: Record<string, string> = {}) {
    const datos = new Map(Object.entries(inicial));
    const almacen: AlmacenDeSeleccion = {
      getItem: (k) => datos.get(k) ?? null,
      setItem: (k, v) => { datos.set(k, v); },
      removeItem: (k) => { datos.delete(k); },
    };
    return { almacen, datos };
  }
  it("guarda, lee sin repetidos y consume borrando la clave", () => {
    const { almacen, datos } = almacenFalso();
    expect(guardarSeleccionEnvios(["a", "b", "a", ""], almacen)).toBe(true);
    expect(almacen.getItem(CLAVE_SELECCION_ENVIOS)).toBe('["a","b"]');
    expect(leerSeleccionEnvios(almacen)).toEqual(["a", "b"]);
    expect(consumirSeleccionEnvios(almacen)).toEqual(["a", "b"]);
    expect(leerSeleccionEnvios(almacen)).toEqual([]);
    expect(datos.has(CLAVE_SELECCION_ENVIOS)).toBe(false);
    expect(guardarSeleccionEnvios([], almacen)).toBe(false);
  });
  it("un valor roto o de otra forma se lee como vacío", () => {
    for (const crudo of ["", "{no-json", '"texto"', '{"a":1}', '[1, null, "ok", ""]', '["ok","ok"]']) {
      const { almacen } = almacenFalso({ [CLAVE_SELECCION_ENVIOS]: crudo });
      expect(leerSeleccionEnvios(almacen)).toEqual(crudo === '[1, null, "ok", ""]' || crudo === '["ok","ok"]' ? ["ok"] : []);
    }
  });
  it("sin almacenamiento o si el navegador lo bloquea, nunca lanza", () => {
    expect(leerSeleccionEnvios(null)).toEqual([]);
    expect(guardarSeleccionEnvios(["a"], null)).toBe(false);
    limpiarSeleccionEnvios(null);
    const roto: AlmacenDeSeleccion = {
      getItem: () => { throw new Error("bloqueado"); },
      setItem: () => { throw new Error("bloqueado"); },
      removeItem: () => { throw new Error("bloqueado"); },
    };
    expect(leerSeleccionEnvios(roto)).toEqual([]);
    expect(guardarSeleccionEnvios(["a"], roto)).toBe(false);
    expect(consumirSeleccionEnvios(roto)).toEqual([]);
    expect(() => limpiarSeleccionEnvios(roto)).not.toThrow();
  });
});

describe("Envíos: navegación", () => {
  it("Envíos NO es una entrada nueva del menú lateral", () => {
    const enlaces = appNavGroups({ pedidos: true }).flatMap((g) => g.items.map((i: { href: string }) => i.href));
    expect(enlaces.some((h: string) => /envios/.test(h))).toBe(false);
  });
  it("Empresa e Impresión viven en Ajustes › Negocio, solo cuando se piden", () => {
    const negocio = (o: Parameters<typeof settingsSections>[0]) => settingsSections(o).find((s) => s.title === "Negocio")?.links ?? [];
    expect(negocio({ envios: true })).toEqual(expect.arrayContaining([
      { href: "/settings/company", label: "Empresa" }, { href: "/settings/printing", label: "Impresión" },
    ]));
    expect(negocio({}).some((l) => l.href === "/settings/company" || l.href === "/settings/printing")).toBe(false);
  });
});

describe("Envíos: enlaces de «Llamar» y «WhatsApp»", () => {
  it("arma tel: y wa.me solo con dígitos (con o sin +, espacios y guiones)", () => {
    expect(enlacesDeContacto("+593 90-000-0001")).toEqual({ tel: "tel:+593900000001", whatsapp: "https://wa.me/593900000001" });
    expect(enlacesDeContacto("593900000001")?.whatsapp).toBe("https://wa.me/593900000001");
  });
  it("sin teléfono utilizable no hay enlaces (el menú dice «Sin teléfono»)", () => {
    for (const t of [null, undefined, "", "   ", "ig", "12345"]) expect(enlacesDeContacto(t)).toBeNull();
  });
});
