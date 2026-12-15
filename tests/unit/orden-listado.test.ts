import { describe, expect, it } from "vitest";
import {
  ariaSortDe,
  compararInstante,
  compararNumero,
  compararTexto,
  escribirOrden,
  leerOrden,
  ordenarPor,
  siguienteOrden,
} from "@/lib/orden-listado";

const IDS = ["id", "fecha", "total"];

describe("leerOrden", () => {
  it("lee columna y dirección", () => {
    expect(leerOrden("?orden=fecha&dir=desc", IDS)).toEqual({ id: "fecha", dir: "desc" });
  });
  it("sin parámetros o con columna desconocida cae al orden por defecto", () => {
    expect(leerOrden("", IDS)).toBeNull();
    expect(leerOrden("?orden=hack", IDS)).toBeNull();
    expect(leerOrden("?orden=constructor", IDS)).toBeNull();
  });
  it("una dirección ilegible o ausente es asc", () => {
    expect(leerOrden("?orden=id", IDS)).toEqual({ id: "id", dir: "asc" });
    expect(leerOrden("?orden=id&dir=zzz", IDS)).toEqual({ id: "id", dir: "asc" });
  });
});

describe("escribirOrden", () => {
  it("conserva el resto de la URL y reemplaza el orden", () => {
    expect(escribirOrden("x=1&orden=id&dir=asc", { id: "total", dir: "desc" })).toBe(
      "x=1&orden=total&dir=desc"
    );
  });
  it("con null quita el orden", () => {
    expect(escribirOrden("x=1&orden=id&dir=asc", null)).toBe("x=1");
  });
  it("ida y vuelta", () => {
    const s = { id: "fecha", dir: "desc" } as const;
    expect(leerOrden(escribirOrden("", s), IDS)).toEqual(s);
  });
});

describe("siguienteOrden y aria-sort", () => {
  it("cicla asc → desc → asc y una columna nueva empieza en asc", () => {
    const a = siguienteOrden(null, "id");
    expect(a).toEqual({ id: "id", dir: "asc" });
    const b = siguienteOrden(a, "id");
    expect(b).toEqual({ id: "id", dir: "desc" });
    expect(siguienteOrden(b, "id")).toEqual({ id: "id", dir: "asc" });
    expect(siguienteOrden(b, "total")).toEqual({ id: "total", dir: "asc" });
  });
  it("aria-sort refleja el estado", () => {
    expect(ariaSortDe(null, "id")).toBe("none");
    expect(ariaSortDe({ id: "id", dir: "asc" }, "id")).toBe("ascending");
    expect(ariaSortDe({ id: "id", dir: "desc" }, "id")).toBe("descending");
    expect(ariaSortDe({ id: "id", dir: "desc" }, "total")).toBe("none");
  });
});

describe("comparadores", () => {
  it("texto sin distinguir mayúsculas ni acentos, en español", () => {
    const orden = ["zeta", "Ángel", "ana", "Ñandú", "nube"].sort(compararTexto);
    expect(orden).toEqual(["ana", "Ángel", "nube", "Ñandú", "zeta"]);
    expect(compararTexto("Ana", "ana")).toBe(0);
  });
  it("texto con números en orden natural", () => {
    expect(["ord_10", "ord_2"].sort(compararTexto)).toEqual(["ord_2", "ord_10"]);
  });
  it("números por valor, no por texto", () => {
    expect([100, 9, 25].sort(compararNumero)).toEqual([9, 25, 100]);
  });
  it("fechas por instante, aun con distinto formato; la ilegible va primero en asc", () => {
    const v = ["2026-03-01T10:00:00-05:00", "2026-03-01T14:00:00Z", "basura", "2026-02-28T23:59:00Z"];
    expect([...v].sort(compararInstante)).toEqual([
      "basura", "2026-02-28T23:59:00Z", "2026-03-01T14:00:00Z", "2026-03-01T10:00:00-05:00",
    ]);
  });
});

describe("ordenarPor", () => {
  const filas = [
    { n: "b", v: 1 }, { n: "a", v: 1 }, { n: "c", v: 0 },
  ];
  it("no muta, respeta la dirección y es estable en empates", () => {
    const asc = ordenarPor(filas, (x, y) => compararNumero(x.v, y.v), "asc");
    expect(asc.map((f) => f.n)).toEqual(["c", "b", "a"]);
    const desc = ordenarPor(filas, (x, y) => compararNumero(x.v, y.v), "desc");
    expect(desc.map((f) => f.n)).toEqual(["b", "a", "c"]);
    expect(filas.map((f) => f.n)).toEqual(["b", "a", "c"]);
  });
});
