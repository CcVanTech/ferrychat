import { describe, expect, it } from "vitest";
import {
  contarPorFiltro,
  filtrarListado,
  hashDeDetalle,
  leerParametroHash,
  normalizarBusqueda,
  patronIlike,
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
