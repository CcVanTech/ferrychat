import { describe, expect, it } from "vitest";
import {
  FILTRO_ENTREGA_TODOS, FILTRO_TODOS, FILTROS_ENTREGA, contarPorFiltro,
  cumpleFiltroEntrega, esFiltroEntrega, filtrarListado, filtrarPorEntrega, hashDeDetalle,
  leerParametroHash, normalizarBusqueda, patronIlike, tipoEntregaDe,
} from "@/lib/listado";

/** 080 — Búsqueda y filtro compartidos por Pedidos e Inventario. */

type Fila = { id: string; cliente: string; estado: string };
const filas: Fila[] = [
  { id: "ord_AB12", cliente: "María Pérez", estado: "borrador" },
  { id: "ord_CD34", cliente: "José Núñez", estado: "confirmado" },
  { id: "ord_EF56", cliente: "Ana Gómez", estado: "confirmado" },
];
const textos = (f: Fila) => [f.id, f.cliente];
const estado = (f: Fila) => f.estado;

describe("080 — normalizar la búsqueda", () => {
  it("ignora mayúsculas, acentos y espacios de los bordes", () => {
    expect(normalizarBusqueda("  MaRÍa ")).toBe("maria");
    expect(normalizarBusqueda("Núñez")).toBe("nunez");
  });
});

describe("080 — filtrar el listado", () => {
  it("sin texto ni filtro devuelve todo, en el mismo orden y sin mutar", () => {
    const copia = [...filas];
    const r = filtrarListado(filas, { texto: "", filtro: "todos", textosDe: textos, filtroDe: estado });
    expect(r).toEqual(filas);
    expect(filas).toEqual(copia);
  });

  it("busca por cualquiera de los textos, sin importar acentos ni mayúsculas", () => {
    const porCliente = filtrarListado(filas, { texto: "maria", filtro: "todos", textosDe: textos, filtroDe: estado });
    expect(porCliente.map((f) => f.id)).toEqual(["ord_AB12"]);
    const porId = filtrarListado(filas, { texto: "cd34", filtro: "todos", textosDe: textos, filtroDe: estado });
    expect(porId.map((f) => f.id)).toEqual(["ord_CD34"]);
  });

  it("filtra por estado y combina con el texto", () => {
    const soloConfirmados = filtrarListado(filas, { texto: "", filtro: "confirmado", textosDe: textos, filtroDe: estado });
    expect(soloConfirmados.map((f) => f.id)).toEqual(["ord_CD34", "ord_EF56"]);
    const combinado = filtrarListado(filas, { texto: "ana", filtro: "confirmado", textosDe: textos, filtroDe: estado });
    expect(combinado.map((f) => f.id)).toEqual(["ord_EF56"]);
    const ninguno = filtrarListado(filas, { texto: "ana", filtro: "borrador", textosDe: textos, filtroDe: estado });
    expect(ninguno).toEqual([]);
  });

  it("todos los términos deben aparecer (en cualquier orden)", () => {
    const r = filtrarListado(filas, { texto: "perez maria", filtro: "todos", textosDe: textos, filtroDe: estado });
    expect(r.map((f) => f.id)).toEqual(["ord_AB12"]);
  });

  it("cuenta por filtro para el contador", () => {
    expect(contarPorFiltro(filas, estado)).toEqual({ borrador: 1, confirmado: 2 });
  });
});

describe("080 — patrón ILIKE de la búsqueda en servidor", () => {
  it("envuelve el texto en % y escapa sus comodines", () => {
    expect(patronIlike("cable")).toBe("%cable%");
    expect(patronIlike("50%")).toBe("%50\\%%");
    expect(patronIlike("a_b")).toBe("%a\\_b%");
    expect(patronIlike("c\\d")).toBe("%c\\\\d%");
  });
});

describe("filtro por tipo de entrega de Pedidos", () => {
  type Pedido = { id: string; cliente: string; estado: string; deliveryType?: string | null };
  const pedidos: Pedido[] = [
    { id: "dom_1", cliente: "Ana", estado: "confirmado", deliveryType: "domicilio" },
    { id: "ret_1", cliente: "Beto", estado: "confirmado", deliveryType: "retiro" },
    { id: "old_1", cliente: "Carla", estado: "borrador" }, // sin campo: pedido antiguo
    { id: "dom_2", cliente: "Diana", estado: "borrador", deliveryType: "domicilio" },
    { id: "raro", cliente: "Eva", estado: "cancelado", deliveryType: "otro" },
  ];
  const opcionesBase = {
    texto: "", filtro: FILTRO_TODOS, textosDe: (p: Pedido) => [p.id, p.cliente], filtroDe: (p: Pedido) => p.estado,
  };

  it("las opciones son Todas, A domicilio y Retiro; «todos» no filtra", () => {
    expect(FILTROS_ENTREGA.map((o) => [o.valor, o.etiqueta])).toEqual([
      ["todos", "Todas"], ["domicilio", "A domicilio"], ["retiro", "Retiro"],
    ]);
    expect(esFiltroEntrega("domicilio")).toBe(true);
    expect(esFiltroEntrega("retiro")).toBe(true);
    expect(esFiltroEntrega("todos")).toBe(true);
    expect(esFiltroEntrega("otro")).toBe(false);
    expect(filtrarPorEntrega(pedidos, FILTRO_ENTREGA_TODOS).map((p) => p.id)).toEqual(pedidos.map((p) => p.id));
    expect(filtrarPorEntrega(pedidos, "").map((p) => p.id)).toEqual(pedidos.map((p) => p.id));
  });

  it("domicilio deja solo los pedidos a domicilio; retiro incluye el antiguo sin deliveryType", () => {
    expect(filtrarPorEntrega(pedidos, "domicilio").map((p) => p.id)).toEqual(["dom_1", "dom_2"]);
    expect(filtrarPorEntrega(pedidos, "retiro").map((p) => p.id)).toEqual(["ret_1", "old_1", "raro"]);
    expect(tipoEntregaDe({})).toBe("retiro");
    expect(tipoEntregaDe({ deliveryType: null })).toBe("retiro");
    expect(tipoEntregaDe({ deliveryType: "domicilio" })).toBe("domicilio");
    expect(cumpleFiltroEntrega({ deliveryType: "raro" }, "retiro")).toBe(true);
    expect(filtrarPorEntrega(pedidos, "raro")).toEqual([]);
  });

  it("se combina con búsqueda, estado y «con saldo» (otro filtro de la pantalla)", () => {
    const confirmados = filtrarListado(pedidos, {
      ...opcionesBase, filtro: "confirmado",
    });
    expect(filtrarPorEntrega(confirmados, "domicilio").map((p) => p.id)).toEqual(["dom_1"]);
    expect(filtrarPorEntrega(confirmados, "retiro").map((p) => p.id)).toEqual(["ret_1"]);
    const porCliente = filtrarListado(pedidos, {
      ...opcionesBase, texto: "diana",
    });
    expect(filtrarPorEntrega(porCliente, "retiro")).toEqual([]);
    expect(filtrarPorEntrega(porCliente, "domicilio").map((p) => p.id)).toEqual(["dom_2"]);
  });

  it("no muta la lista de entrada", () => {
    const copia = [...pedidos];
    filtrarPorEntrega(pedidos, "domicilio");
    expect(pedidos).toEqual(copia);
  });
});

describe("080 — enlace profundo del cajón", () => {
  it("lee y escribe #pedido= / #articulo=", () => {
    expect(leerParametroHash("#pedido=ord_1", "pedido")).toBe("ord_1");
    expect(leerParametroHash("#articulo=ord_1", "pedido")).toBeNull();
    expect(leerParametroHash("", "pedido")).toBeNull();
    expect(leerParametroHash("#pedido=", "pedido")).toBeNull();
    expect(leerParametroHash("#pedido=%E0%A4%A", "pedido")).toBeNull();
    expect(hashDeDetalle("articulo", "inv 1")).toBe("#articulo=inv%201");
    expect(hashDeDetalle("articulo", null)).toBe("");
    expect(leerParametroHash(hashDeDetalle("articulo", "inv 1"), "articulo")).toBe("inv 1");
  });
});
