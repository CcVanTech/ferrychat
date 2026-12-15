import { describe, expect, it } from "vitest";
import {
  CLAVE_VISTA_PEDIDOS,
  claveFiltroFecha,
  guardarFiltroFechaEn,
  guardarVistaEn,
  leerFiltroFechaEn,
  leerVistaEn,
  vistaPermitida,
  vistaPorDefecto,
  type Almacen,
} from "@/lib/pedidos-vista";

/** 080 — Preferencia Lista | Tabla del listado de Pedidos. */

function memoria(): Almacen & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
  };
}

describe("080 — vista de pedidos en el navegador", () => {
  it("sin preferencia guardada, la lista es la vista por defecto", () => {
    expect(leerVistaEn(memoria())).toBe("lista");
  });

  it("guarda y devuelve la tabla", () => {
    const a = memoria();
    guardarVistaEn(a, "tabla");
    expect(leerVistaEn(a)).toBe("tabla");
    expect(a.datos.get(CLAVE_VISTA_PEDIDOS)).toBe("tabla");
  });

  it("guarda y devuelve la vista de tarjetas", () => {
    const a = memoria();
    guardarVistaEn(a, "tarjetas");
    expect(leerVistaEn(a)).toBe("tarjetas");
    expect(a.datos.get(CLAVE_VISTA_PEDIDOS)).toBe("tarjetas");
  });

  it("una pantalla sin tarjetas cae a la lista aunque el valor guardado sea «tarjetas»", () => {
    expect(vistaPermitida("tarjetas", false)).toBe("lista");
    expect(vistaPermitida("tarjetas", true)).toBe("tarjetas");
    // Lista y tabla no dependen de la prop.
    expect(vistaPermitida("tabla", false)).toBe("tabla");
    expect(vistaPermitida("lista", false)).toBe("lista");
  });

  it("un valor desconocido vuelve a la lista sin lanzar", () => {
    const a = memoria();
    a.setItem(CLAVE_VISTA_PEDIDOS, "cuadrícula");
    expect(leerVistaEn(a)).toBe("lista");
  });

  it("si el almacenamiento falla, la pantalla sigue con la lista", () => {
    const roto: Almacen = {
      getItem: () => {
        throw new Error("modo privado");
      },
      setItem: () => {
        throw new Error("modo privado");
      },
    };
    expect(leerVistaEn(roto)).toBe("lista");
    expect(() => guardarVistaEn(roto, "tabla")).not.toThrow();
  });
});

describe("080 — filtro de fecha guardado por pantalla", () => {
  it("sin valor guardado manda «todas»", () => {
    expect(leerFiltroFechaEn(memoria(), "ferrychat.pedidos.fecha")).toEqual({ tipo: "todas" });
  });

  it("guarda y devuelve un personalizado con sus fechas", () => {
    const a = memoria();
    const filtro = { tipo: "personalizado" as const, desde: "2026-02-10", hasta: "2026-02-12" };
    guardarFiltroFechaEn(a, filtro, "ferrychat.inventario.fecha");
    expect(leerFiltroFechaEn(a, "ferrychat.inventario.fecha")).toEqual(filtro);
  });

  it("cada pantalla tiene su clave, y Movimientos la suya", () => {
    expect(claveFiltroFecha("pedidos")).toBe("ferrychat.pedidos.fecha");
    expect(claveFiltroFecha("inventario")).toBe("ferrychat.inventario.fecha");
    expect(claveFiltroFecha("movimientos")).toBe("ferrychat.movimientos.fecha");
    const a = memoria();
    guardarFiltroFechaEn(a, { tipo: "hoy" }, claveFiltroFecha("pedidos"));
    expect(leerFiltroFechaEn(a, claveFiltroFecha("inventario"))).toEqual({ tipo: "todas" });
  });

  it("un JSON roto o un tipo desconocido cae a «todas» sin lanzar", () => {
    const a = memoria();
    a.setItem("ferrychat.pedidos.fecha", "{no-es-json");
    expect(leerFiltroFechaEn(a, "ferrychat.pedidos.fecha")).toEqual({ tipo: "todas" });
    a.setItem("ferrychat.pedidos.fecha", JSON.stringify({ tipo: "semana" }));
    expect(leerFiltroFechaEn(a, "ferrychat.pedidos.fecha")).toEqual({ tipo: "todas" });
  });

  it("si el almacenamiento falla, el filtro cae a «todas»", () => {
    const roto: Almacen = {
      getItem: () => {
        throw new Error("modo privado");
      },
      setItem: () => {
        throw new Error("modo privado");
      },
    };
    expect(leerFiltroFechaEn(roto, "ferrychat.pedidos.fecha")).toEqual({ tipo: "todas" });
    expect(() =>
      guardarFiltroFechaEn(roto, { tipo: "hoy" }, "ferrychat.pedidos.fecha")
    ).not.toThrow();
  });
});

describe("vista por defecto de cada pantalla", () => {
  it("Inventario abre en tarjetas; Pedidos y Movimientos, en lista", () => {
    expect(vistaPorDefecto("inventario")).toBe("tarjetas");
    expect(vistaPorDefecto("pedidos")).toBe("lista");
    expect(vistaPorDefecto("movimientos")).toBe("lista");
  });

  it("sin preferencia manda el default de la pantalla; con preferencia, la preferencia", () => {
    expect(leerVistaEn(memoria(), "ferrychat.inventario.vista", "tarjetas")).toBe("tarjetas");
    const a = memoria();
    guardarVistaEn(a, "tabla", "ferrychat.inventario.vista");
    expect(leerVistaEn(a, "ferrychat.inventario.vista", "tarjetas")).toBe("tabla");
  });

  it("un valor roto o un almacén que lanza caen al default pedido", () => {
    const a = memoria();
    a.setItem("k", "rara");
    expect(leerVistaEn(a, "k", "tarjetas")).toBe("tarjetas");
    const roto = { getItem: () => { throw new Error("x"); }, setItem: () => undefined };
    expect(leerVistaEn(roto, "k", "tarjetas")).toBe("tarjetas");
  });

  it("sin porDefecto, leerVistaEn sigue cayendo a la lista", () => {
    expect(leerVistaEn(memoria(), "k")).toBe("lista");
  });
});
