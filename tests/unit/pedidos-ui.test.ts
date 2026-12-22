import { describe, expect, it } from "vitest";
import {
  accionesDeBarra, agruparPedidos, avisoRepetir, cambiosDelPedido, direccionValida, filtrosActivos,
  filtrosPorDefecto, hayBorrador, leerFiltros, lineasParaRepetir, metaDeLineas, paginar,
  pedidoQueAbreDirecto, permisosDeEdicion, puedeCancelar, textoLinea2, textoStockInsuficiente,
  leerPestana, type PedidoListado,
} from "@/lib/pedidos-ui";

const AHORA = new Date("2026-12-11T15:00:00");
const p = (id: string, status: string, createdAt: string, extra: Partial<PedidoListado> = {}): PedidoListado => ({
  id, status, createdAt, totalMinor: 1000, currency: "MXN", ...extra,
});
const PEDIDOS = [
  p("a", "borrador", "2026-12-11T10:00:00"),
  p("b", "entregado", "2026-12-01T10:00:00", { deliveryType: "domicilio" }),
  p("c", "preparando", "2026-12-10T10:00:00", { deliveryType: "domicilio" }),
  p("d", "cancelado", "2026-10-01T10:00:00"),
];

describe("pedidos-ui: agrupar y filtrar", () => {
  it("por defecto solo muestra los en curso, recientes primero", () => {
    const g = agruparPedidos(PEDIDOS, filtrosPorDefecto(), AHORA);
    expect(g.enCurso.map((x) => x.id)).toEqual(["a", "c"]);
    expect(g.anteriores).toEqual([]);
    expect(g.visibles).toBe(2);
    expect(g.total).toBe(4);
  });
  it("con todos los estados separa En curso y Anteriores", () => {
    const f = { ...filtrosPorDefecto(), estados: ["borrador", "confirmado", "preparando", "entregado", "cancelado"] as never };
    const g = agruparPedidos(PEDIDOS, f, AHORA);
    expect(g.anteriores.map((x) => x.id)).toEqual(["b", "d"]);
  });
  it("tipo y período son de una opción y se combinan", () => {
    const f = { estados: ["preparando", "entregado"] as never, tipo: "domicilio" as const, periodo: "7" as const };
    expect(agruparPedidos(PEDIDOS, f, AHORA).enCurso.map((x) => x.id)).toEqual(["c"]);
    expect(agruparPedidos(PEDIDOS, { ...f, periodo: "30" }, AHORA).visibles).toBe(2);
    expect(agruparPedidos(PEDIDOS, { ...f, periodo: "hoy" }, AHORA).visibles).toBe(0);
  });
  it("cuenta solo los filtros distintos del defecto", () => {
    expect(filtrosActivos(filtrosPorDefecto())).toBe(0);
    expect(filtrosActivos({ estados: ["borrador"], tipo: "retiro", periodo: "hoy" })).toBe(3);
    // El orden de los estados no cuenta como cambio.
    expect(filtrosActivos({ ...filtrosPorDefecto(), estados: ["preparando", "borrador", "confirmado"] })).toBe(0);
  });
  it("lee filtros guardados y descarta lo inválido", () => {
    const f = { estados: ["entregado"], tipo: "retiro", periodo: "30" };
    expect(leerFiltros(JSON.stringify(f))).toEqual(f);
    expect(leerFiltros("no json")).toEqual(filtrosPorDefecto());
    expect(leerFiltros(JSON.stringify({ ...f, estados: ["raro"] }))).toEqual(filtrosPorDefecto());
    expect(leerFiltros(null)).toEqual(filtrosPorDefecto());
  });
});

describe("pedidos-ui: apertura directa y alerta", () => {
  it("abre directo solo con exactamente 1 pedido en curso", () => {
    expect(pedidoQueAbreDirecto([p("a", "borrador", "2026-12-11T10:00:00"), p("b", "entregado", "2026-12-01T10:00:00")])).toBe("a");
    expect(pedidoQueAbreDirecto(PEDIDOS)).toBeNull();
    expect(pedidoQueAbreDirecto([])).toBeNull();
  });
  it("la alerta de la pestaña es cualquier borrador", () => {
    expect(hayBorrador(PEDIDOS)).toBe(true);
    expect(hayBorrador(PEDIDOS.filter((x) => x.status !== "borrador"))).toBe(false);
  });
  it("la pestaña recordada solo acepta valores conocidos", () => {
    expect(leerPestana("pedidos")).toBe("pedidos");
    expect(leerPestana("x")).toBe("detalles");
    expect(leerPestana(null)).toBe("detalles");
  });
});

describe("pedidos-ui: acciones y edición por estado", () => {
  it("una acción primaria por estado", () => {
    expect(accionesDeBarra("borrador")).toEqual({ primaria: "confirmar" });
    expect(accionesDeBarra("confirmado")).toEqual({ primaria: "preparando", secundaria: "volver_borrador" });
    expect(accionesDeBarra("preparando")).toEqual({ primaria: "entregado" });
    expect(accionesDeBarra("entregado")).toEqual({ primaria: "repetir" });
    expect(accionesDeBarra("cancelado")).toEqual({ primaria: "reabrir", secundaria: "repetir" });
  });
  it("cancelar solo donde la transición existe", () => {
    expect(["borrador", "confirmado", "preparando"].every((e) => puedeCancelar(e as never))).toBe(true);
    expect(puedeCancelar("entregado")).toBe(false);
    expect(puedeCancelar("cancelado")).toBe(false);
  });
  it("permisos según estado", () => {
    expect(permisosDeEdicion("borrador")).toEqual({ articulos: true, tipo: true, direccionNota: true, soloLectura: false });
    expect(permisosDeEdicion("preparando")).toEqual({ articulos: false, tipo: false, direccionNota: true, soloLectura: false });
    expect(permisosDeEdicion("cancelado").soloLectura).toBe(true);
  });
  it("domicilio exige dirección", () => {
    expect(direccionValida("retiro", "")).toBe(true);
    expect(direccionValida("domicilio", "  ")).toBe(false);
    expect(direccionValida("domicilio", "Calle 1")).toBe(true);
  });
});

describe("pedidos-ui: repetir pedido", () => {
  const catalogo = [
    { id: "i1", name: "Cemento", stock: 10, active: true },
    { id: "i2", name: "Clavos", stock: 0, active: true },
    { id: "i3", name: "Pintura", stock: 5, active: false },
    { id: "i4", name: "Tubo", stock: 2, active: true },
  ];
  it("copia lo disponible, descarta lo agotado/inactivo/borrado y ajusta al stock", () => {
    const r = lineasParaRepetir([
      { inventoryItemId: "i1", name: "Cemento", quantity: 3 },
      { inventoryItemId: "i2", name: "Clavos", quantity: 1 },
      { inventoryItemId: "i3", name: "Pintura", quantity: 1 },
      { inventoryItemId: "i4", name: "Tubo", quantity: 5 },
      { inventoryItemId: "x", name: "Fantasma", quantity: 1 },
    ], catalogo);
    expect(r.lines).toEqual([{ inventoryItemId: "i1", quantity: 3 }, { inventoryItemId: "i4", quantity: 2 }]);
    expect(r.sinStock).toEqual(["Clavos", "Pintura", "Fantasma"]);
    expect(r.ajustados).toEqual(["Tubo"]);
    expect(avisoRepetir(r)).toBe("Sin stock: Clavos, Pintura, Fantasma (no se agregó). Cantidad ajustada al stock: Tubo");
  });
  it("sin nada que avisar, el aviso es vacío", () => {
    expect(avisoRepetir({ sinStock: [], ajustados: [] })).toBe("");
  });
});

describe("pedidos-ui: textos", () => {
  it("nombra el artículo sin stock", () => {
    expect(textoStockInsuficiente([{ name: "Cable 12 AWG", disponible: 3, pedido: 5 }]))
      .toBe("No hay suficiente de «Cable 12 AWG»: quedan 3, el pedido pide 5.");
    expect(textoStockInsuficiente(undefined)).toContain("No hay existencias suficientes");
  });
  it("meta de líneas con plurales", () => {
    expect(metaDeLineas([{ quantity: 1 }])).toBe("1 artículo · 1 unidad");
    expect(metaDeLineas([{ quantity: 2 }, { quantity: 3 }])).toBe("2 artículos · 5 unidades");
  });
  it("línea 2: tipo · fecha · artículos", () => {
    expect(textoLinea2(p("a", "borrador", "2026-12-11T09:40:00Z", { lineCount: 3 }), AHORA, true, "UTC")).toBe("Retiro · Hoy · 09:40 · 3 artículos");
    expect(textoLinea2(p("a", "borrador", "2026-12-10T09:40:00Z", { deliveryType: "domicilio", lineCount: 1 }), AHORA, true, "UTC"))
      .toBe("A domicilio · Ayer · 09:40 · 1 artículo");
  });
  it("pagina en cliente", () => {
    const r = paginar(Array.from({ length: 23 }, (_, i) => i), 10);
    expect(r.visibles).toHaveLength(10);
    expect(r.total).toBe(23);
    expect(r.hayMas).toBe(true);
    expect(paginar([1, 2], 10).hayMas).toBe(false);
  });
  it("cambios del pedido: estados y campos, recientes primero", () => {
    const c = cambiosDelPedido(
      [{ id: "1", fromStatus: null, toStatus: "borrador", occurredAt: "2026-12-10T10:00:00Z" },
       { id: "2", fromStatus: "borrador", toStatus: "confirmado", occurredAt: "2026-12-10T12:00:00Z" }],
      [{ id: "9", kind: "direccion", occurredAt: "2026-12-10T13:00:00Z" }]
    );
    expect(c.map((x) => x.texto)).toEqual(["Dirección cambiada", "Confirmado", "Borrador creado"]);
    expect(cambiosDelPedido([], undefined)).toEqual([]);
  });
});
