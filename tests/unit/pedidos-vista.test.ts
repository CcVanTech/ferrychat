import { describe, expect, it } from "vitest";
import {
  CLAVE_VISTA_PEDIDOS,
  guardarVistaEn,
  leerVistaEn,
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
