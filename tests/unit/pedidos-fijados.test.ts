import { describe, expect, it } from "vitest";
import {
  CLAVE_PEDIDOS_FIJADOS, MAX_FIJADOS_GUARDADOS, alternarFijado, guardarFijadosEn, leerFijadosDeTexto,
  leerFijadosEn, normalizarFijados, ordenarConFijados, prepararParaGuardar, type Almacen,
} from "@/lib/pedidos-fijados";

function almacenEnMemoria(inicial: Record<string, string> = {}): Almacen & { datos: Record<string, string> } {
  const datos = { ...inicial };
  return {
    datos,
    getItem: (k) => (k in datos ? datos[k]! : null),
    setItem: (k, v) => { datos[k] = v; },
  };
}
const roto: Almacen = {
  getItem: () => { throw new Error("bloqueado"); },
  setItem: () => { throw new Error("lleno"); },
};
const pedidos = ["a", "b", "c", "d"].map((id) => ({ id }));
const ids = (l: { id: string }[]) => l.map((p) => p.id);

describe("083 — orden con fijados (E1–E3, E5)", () => {
  it("sin fijados deja el orden tal cual", () => {
    expect(ids(ordenarConFijados(pedidos, []))).toEqual(["a", "b", "c", "d"]);
  });
  it("fijar el 3.º y luego el 1.º: suben en ese orden y el resto queda intacto", () => {
    expect(ids(ordenarConFijados(pedidos, ["c", "a"]))).toEqual(["c", "a", "b", "d"]);
  });
  it("quitar el fijado devuelve la fila a su lugar natural", () => {
    const fijados = alternarFijado(alternarFijado([], "c"), "a");
    expect(ids(ordenarConFijados(pedidos, alternarFijado(fijados, "c")))).toEqual(["a", "b", "c", "d"]);
  });
  it("un fijado que no está en la lista (filtro, cerrado) se ignora sin ocupar lugar", () => {
    expect(ids(ordenarConFijados(pedidos, ["zzz", "b"]))).toEqual(["b", "a", "c", "d"]);
  });
  it("no muta la entrada y no duplica", () => {
    const copia = [...pedidos];
    expect(ids(ordenarConFijados(pedidos, ["b", "b"]))).toEqual(["b", "a", "c", "d"]);
    expect(pedidos).toEqual(copia);
  });
  it("alternar es idempotente en pares y el último fijado queda al final", () => {
    expect(alternarFijado(["x"], "y")).toEqual(["x", "y"]);
    expect(alternarFijado(["x", "y"], "x")).toEqual(["y"]);
  });
});

describe("083 — normalización de la lectura (F2, F4)", () => {
  it("descarta lo que no es cadena, lo vacío y los duplicados", () => {
    expect(normalizarFijados(["a", 3, null, "", "a", "b", {}, "  "])).toEqual(["a", "b"]);
  });
  it("lo que no es lista da lista vacía", () => {
    expect(normalizarFijados("a")).toEqual([]);
    expect(normalizarFijados({ 0: "a" })).toEqual([]);
    expect(normalizarFijados(null)).toEqual([]);
  });
  it("JSON roto, vacío o ausente: vacío y sin lanzar", () => {
    expect(leerFijadosDeTexto("{")).toEqual([]);
    expect(leerFijadosDeTexto("")).toEqual([]);
    expect(leerFijadosDeTexto(null)).toEqual([]);
    expect(leerFijadosDeTexto('["a","b"]')).toEqual(["a", "b"]);
  });
  it("leer NO poda: conserva ids que hoy no aparecen", () => {
    const a = almacenEnMemoria({ [CLAVE_PEDIDOS_FIJADOS]: '["ord_viejo","b"]' });
    expect(leerFijadosEn(a)).toEqual(["ord_viejo", "b"]);
    expect(a.datos[CLAVE_PEDIDOS_FIJADOS]).toBe('["ord_viejo","b"]');
  });
});

describe("083 — persistencia tolerante (F1–F3)", () => {
  it("guarda y vuelve a leer el mismo orden", () => {
    const a = almacenEnMemoria();
    expect(guardarFijadosEn(a, ["c", "a"])).toBe(true);
    expect(leerFijadosEn(a)).toEqual(["c", "a"]);
  });
  it("la clave lleva el prefijo del spec", () => {
    expect(CLAVE_PEDIDOS_FIJADOS.startsWith("ferrychat.pedidos.fijados")).toBe(true);
  });
  it("un almacén que lanza no rompe ni al leer ni al guardar", () => {
    expect(leerFijadosEn(roto)).toEqual([]);
    expect(guardarFijadosEn(roto, ["a"])).toBe(false);
  });
  it("al guardar normaliza y acota, quedándose con los más recientes", () => {
    const muchos = Array.from({ length: MAX_FIJADOS_GUARDADOS + 5 }, (_, n) => `p${n}`);
    const listos = prepararParaGuardar([...muchos, "p0"]);
    expect(listos.length).toBe(MAX_FIJADOS_GUARDADOS);
    expect(listos.at(-1)).toBe(`p${MAX_FIJADOS_GUARDADOS + 4}`);
    expect(prepararParaGuardar(["a", "a", 1 as unknown as string])).toEqual(["a"]);
  });
});
