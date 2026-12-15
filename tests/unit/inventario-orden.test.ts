import { describe, expect, it } from "vitest";
import {
  CLAVE_ORDEN_INVENTARIO, ORDEN_POR_DEFECTO, guardarOrdenEn, leerOrdenEn, ordenarArticulos,
} from "@/lib/inventario-orden";

const a = (name: string, stock: number, priceMinor: number, updatedAt: string) => ({ name, stock, priceMinor, updatedAt });
const LISTA = [
  a("Pintura", 8, 15000, "2026-12-01T10:00:00Z"),
  a("árbol", 0, 90000, "2026-12-05T10:00:00Z"),
  a("Cable", 50, 5000, "2026-11-01T10:00:00Z"),
  a("Brocha", 8, 5000, "2026-12-03T10:00:00Z"),
];
const nombres = (xs: readonly { name: string }[]) => xs.map((x) => x.name);

describe("inventario — orden de Lista y Tarjetas", () => {
  it("nombre A-Z sin distinguir acentos ni mayúsculas", () => {
    expect(nombres(ordenarArticulos(LISTA, "nombre"))).toEqual(["árbol", "Brocha", "Cable", "Pintura"]);
  });
  it("existencia de menor a mayor; el empate se resuelve por nombre", () => {
    expect(nombres(ordenarArticulos(LISTA, "existencia"))).toEqual(["árbol", "Brocha", "Pintura", "Cable"]);
  });
  it("precio de menor a mayor con desempate por nombre", () => {
    expect(nombres(ordenarArticulos(LISTA, "precio"))).toEqual(["Brocha", "Cable", "Pintura", "árbol"]);
  });
  it("actualizado reciente: lo último primero", () => {
    expect(nombres(ordenarArticulos(LISTA, "actualizado"))).toEqual(["árbol", "Brocha", "Pintura", "Cable"]);
  });
  it("no muta la lista original", () => {
    const copia = [...LISTA];
    ordenarArticulos(LISTA, "nombre");
    expect(LISTA).toEqual(copia);
  });
});

describe("inventario — preferencia de orden", () => {
  const almacen = (v: string | null) => {
    const datos = new Map<string, string>();
    if (v !== null) datos.set(CLAVE_ORDEN_INVENTARIO, v);
    return { datos, getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, x: string) => void datos.set(k, x) };
  };
  it("sin valor o con uno desconocido cae a «actualizado»", () => {
    expect(ORDEN_POR_DEFECTO).toBe("actualizado");
    expect(leerOrdenEn(almacen(null))).toBe("actualizado");
    expect(leerOrdenEn(almacen("otro"))).toBe("actualizado");
  });
  it("guarda y vuelve a leer", () => {
    const al = almacen(null);
    guardarOrdenEn(al, "precio");
    expect(leerOrdenEn(al)).toBe("precio");
  });
  it("un almacén que lanza no rompe nada", () => {
    const roto = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(leerOrdenEn(roto)).toBe("actualizado");
    expect(() => guardarOrdenEn(roto, "nombre")).not.toThrow();
  });
});
