import { describe, expect, it } from "vitest";
import {
  CLAVE_VISTA_CAJON, alternarSeleccion, guardarVistaCajon, leerVistaCajon, normalizarVistaCajon, quitarSeleccionados,
  restaurarQuitados, seleccionVigente, textoFranjaAvisos, textoQuitado, textoSeleccion,
} from "@/lib/pedidos-renglones";

const id = (x: { id: string }) => x.id;
const filas = ["a", "b", "c", "d"].map((k) => ({ id: k }));

describe("082 — vista del cajón", () => {
  it("sin valor o con uno roto manda la Cómoda", () => {
    expect(normalizarVistaCajon(null)).toBe("comoda");
    expect(normalizarVistaCajon("tabla")).toBe("comoda");
    expect(normalizarVistaCajon("lista")).toBe("lista");
    expect(leerVistaCajon(undefined)).toBe("comoda");
  });
  it("guarda y lee; un almacén roto nunca lanza", () => {
    const m = new Map<string, string>();
    const bueno = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    guardarVistaCajon(bueno, "lista");
    expect(m.get(CLAVE_VISTA_CAJON)).toBe("lista");
    expect(leerVistaCajon(bueno)).toBe("lista");
    const roto = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(() => guardarVistaCajon(roto, "lista")).not.toThrow();
    expect(leerVistaCajon(roto)).toBe("comoda");
  });
});

describe("082 — selección, quitar y deshacer", () => {
  it("alterna sin mutar", () => {
    const a = new Set(["a"]);
    const b = alternarSeleccion(a, "b");
    expect([...a]).toEqual(["a"]);
    expect([...b].sort()).toEqual(["a", "b"]);
    expect([...alternarSeleccion(b, "a")]).toEqual(["b"]);
  });
  it("descarta ids que ya no existen", () => {
    expect([...seleccionVigente(new Set(["a", "z"]), ["a", "b"])]).toEqual(["a"]);
  });
  it("quitar recuerda la posición y deshacer la restaura", () => {
    const { restantes, quitados } = quitarSeleccionados(filas, id, new Set(["b", "d"]));
    expect(restantes.map(id)).toEqual(["a", "c"]);
    expect(quitados.map((q) => [q.item.id, q.indice])).toEqual([["b", 1], ["d", 3]]);
    expect(restaurarQuitados(restantes, quitados, id).map(id)).toEqual(["a", "b", "c", "d"]);
  });
  it("deshacer no duplica lo que ya volvió", () => {
    const { restantes, quitados } = quitarSeleccionados(filas, id, new Set(["a"]));
    expect(restaurarQuitados([...restantes, { id: "a" }], quitados, id).map(id)).toEqual(["b", "c", "d", "a"]);
  });
  it("textos", () => {
    expect(textoQuitado(["Cable"])).toBe("Quitado: Cable");
    expect(textoQuitado(["a", "b"])).toBe("Quitados: 2 artículos");
    expect(textoSeleccion(1)).toBe("1 seleccionado");
    expect(textoSeleccion(3)).toBe("3 seleccionados");
  });
  it("franja: «precio(s)» solo si todo es de precio", () => {
    expect(textoFranjaAvisos([{ tipo: "precio" }])).toBe("1 precio sin aplicar");
    expect(textoFranjaAvisos([{ tipo: "precio" }, { tipo: "precio" }])).toBe("2 precios sin aplicar");
    expect(textoFranjaAvisos([{ tipo: "precio" }, { tipo: "stock" }])).toBe("2 cambios sin aplicar");
    expect(textoFranjaAvisos([{ tipo: "stock" }])).toBe("1 cambio sin aplicar");
  });
});
