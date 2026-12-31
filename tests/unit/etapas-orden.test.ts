import { describe, expect, it } from "vitest";
import {
  cambiosDePosicion,
  mismoOrden,
  moverIndice,
  ordenarEtapas,
  ordenarEtapasPor,
  reordenarPorArrastre,
} from "@/lib/etapas-orden";

const etapas = [
  { id: "a", position: 0 },
  { id: "b", position: 1 },
  { id: "c", position: 2 },
  { id: "d", position: 3 },
];

describe("141 — orden nuevo al arrastrar una etapa sobre otra", () => {
  it("arrastrar una etapa a otro índice la inserta ahí y corre las demás", () => {
    expect(reordenarPorArrastre(["a", "b", "c", "d"], "a", "c")).toEqual([
      "b",
      "c",
      "a",
      "d",
    ]);
    expect(reordenarPorArrastre(["a", "b", "c", "d"], "d", "b")).toEqual([
      "a",
      "d",
      "b",
      "c",
    ]);
  });

  it("soltar sobre sí misma o fuera de la lista no cambia el orden", () => {
    expect(reordenarPorArrastre(["a", "b"], "a", "a")).toEqual(["a", "b"]);
    expect(reordenarPorArrastre(["a", "b"], "a", null)).toEqual(["a", "b"]);
    expect(reordenarPorArrastre(["a", "b"], "x", "b")).toEqual(["a", "b"]);
    expect(reordenarPorArrastre(["a", "b"], "a", "x")).toEqual(["a", "b"]);
  });

  it("no muta la lista recibida", () => {
    const original = ["a", "b", "c"];
    reordenarPorArrastre(original, "a", "c");
    expect(original).toEqual(["a", "b", "c"]);
  });
});

describe("141 — posiciones a guardar por PATCH", () => {
  it("reasigna 0..n-1 en el orden nuevo y solo devuelve lo que cambia", () => {
    const cambios = cambiosDePosicion(["b", "c", "a", "d"], etapas);
    expect(cambios).toEqual([
      { id: "b", position: 0 },
      { id: "c", position: 1 },
      { id: "a", position: 2 },
    ]);
  });

  it("sanea posiciones no correlativas sin romper el orden", () => {
    const huecos = [
      { id: "a", position: 0 },
      { id: "b", position: 10 },
      { id: "c", position: 42 },
    ];
    expect(cambiosDePosicion(["c", "a", "b"], huecos)).toEqual([
      { id: "c", position: 0 },
      { id: "a", position: 1 },
      { id: "b", position: 2 },
    ]);
  });

  it("las etapas que falten en el orden van al final por su posición", () => {
    const cambios = cambiosDePosicion(["c", "a"], etapas);
    expect(cambios).toEqual([
      { id: "c", position: 0 },
      { id: "a", position: 1 },
      { id: "b", position: 2 },
    ]);
  });

  it("mismo orden ⇒ ningún PATCH", () => {
    expect(
      cambiosDePosicion(
        ["a", "b", "c", "d"],
        etapas
      )
    ).toEqual([]);
  });
});

describe("141 — utilidades de orden", () => {
  it("ordena por posición sin mutar y es estable en empates", () => {
    const revueltas = [
      { id: "c", position: 2 },
      { id: "a", position: 0 },
      { id: "b", position: 1 },
    ];
    expect(ordenarEtapas(revueltas).map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(revueltas.map((e) => e.id)).toEqual(["c", "a", "b"]);
  });

  it("moverIndice respeta los límites", () => {
    expect(moverIndice(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moverIndice(["a", "b", "c"], 0, 9)).toEqual(["a", "b", "c"]);
    expect(moverIndice(["a", "b", "c"], -1, 1)).toEqual(["a", "b", "c"]);
  });

  it("ordenarEtapasPor pone al frente el orden pedido y conserva el resto", () => {
    expect(
      ordenarEtapasPor(etapas, ["c", "a"]).map((e) => e.id)
    ).toEqual(["c", "a", "b", "d"]);
  });

  it("mismoOrden compara contenido y longitud", () => {
    expect(mismoOrden(["a", "b"], ["a", "b"])).toBe(true);
    expect(mismoOrden(["a", "b"], ["b", "a"])).toBe(false);
    expect(mismoOrden(["a"], ["a", "b"])).toBe(false);
  });
});
