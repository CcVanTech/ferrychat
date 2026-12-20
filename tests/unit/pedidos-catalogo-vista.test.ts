import { describe, expect, it } from "vitest";
import {
  CLAVE_VISTA_CATALOGO, guardarVistaCatalogo, leerVistaCatalogo, normalizarVistaCatalogo,
} from "@/lib/pedidos-catalogo-vista";
import { CLAVE_VISTA_CAJON } from "@/lib/pedidos-renglones";

function almacenEnMemoria() {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => { datos.set(k, v); },
  };
}

describe("083 §G — vista del catálogo de pedidos", () => {
  it("usa una clave propia, distinta de la del cajón", () => {
    expect(CLAVE_VISTA_CATALOGO).toBe("ferrychat.pedidos.catalogo-vista");
    expect(CLAVE_VISTA_CATALOGO).not.toBe(CLAVE_VISTA_CAJON);
  });

  it("G1: sin valor o con uno roto abre en Lista", () => {
    expect(normalizarVistaCatalogo(null)).toBe("lista");
    expect(normalizarVistaCatalogo("comoda")).toBe("lista");
    expect(normalizarVistaCatalogo(42)).toBe("lista");
    expect(leerVistaCatalogo(undefined)).toBe("lista");
    expect(leerVistaCatalogo(null)).toBe("lista");
    expect(leerVistaCatalogo(almacenEnMemoria())).toBe("lista");
  });

  it("G3: recuerda la rejilla y la lista elegidas", () => {
    const a = almacenEnMemoria();
    guardarVistaCatalogo(a, "rejilla");
    expect(a.datos.get(CLAVE_VISTA_CATALOGO)).toBe("rejilla");
    expect(leerVistaCatalogo(a)).toBe("rejilla");
    guardarVistaCatalogo(a, "lista");
    expect(leerVistaCatalogo(a)).toBe("lista");
  });

  it("un valor roto guardado cae a Lista", () => {
    const a = almacenEnMemoria();
    a.datos.set(CLAVE_VISTA_CATALOGO, "{no es una vista");
    expect(leerVistaCatalogo(a)).toBe("lista");
  });

  it("un almacenamiento que lanza nunca rompe", () => {
    const roto = {
      getItem: () => { throw new Error("SecurityError"); },
      setItem: () => { throw new Error("QuotaExceeded"); },
    };
    expect(leerVistaCatalogo(roto)).toBe("lista");
    expect(() => guardarVistaCatalogo(roto, "rejilla")).not.toThrow();
  });
});
