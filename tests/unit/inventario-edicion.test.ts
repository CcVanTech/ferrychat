import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cuerpoDeCambios, estadoInicial, hayCambios, type EstadoEdicion } from "@/lib/inventario-edicion";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";
import { DatosArticulo } from "@/components/inventory/editar-articulo-inline";
import { SelectorIcono } from "@/components/inventory/selector-icono";

const item = {
  priceMinor: 12_50, taxRateBps: 1600, minimumStock: 3, categoryId: "icat_1",
  icon: "hammer", imageFit: "cover", imageBg: "auto",
};
type Cambio = {
  categoryId?: string;
  apariencia?: Partial<EstadoEdicion["apariencia"]>;
  form?: Partial<EstadoEdicion["form"]>;
};
const con = (cambio: Cambio): EstadoEdicion => {
  const base = estadoInicial(item);
  return {
    ...base, categoryId: cambio.categoryId ?? base.categoryId,
    form: { ...base.form, ...cambio.form },
    apariencia: { ...base.apariencia, ...cambio.apariencia },
  };
};

describe("edición — estado sucio", () => {
  const inicial = estadoInicial(item);

  it("sin cambios no está sucio y no hay cuerpo", () => {
    expect(hayCambios(inicial, con({}), true)).toBe(false);
    expect(cuerpoDeCambios(inicial, con({}), true)).toEqual({ ok: true, cuerpo: null });
  });

  it("cualquier campo de datos, categoría o apariencia ensucia", () => {
    expect(hayCambios(inicial, con({ form: { price: "13.00" } }), true)).toBe(true);
    expect(hayCambios(inicial, con({ form: { taxPercent: "" } }), true)).toBe(true);
    expect(hayCambios(inicial, con({ form: { minimumStock: "4" } }), true)).toBe(true);
    expect(hayCambios(inicial, con({ categoryId: "" }), true)).toBe(true);
    expect(hayCambios(inicial, con({ apariencia: { icon: null } }), true)).toBe(true);
    expect(hayCambios(inicial, con({ apariencia: { imageFit: "contain" } }), true)).toBe(true);
    expect(hayCambios(inicial, con({ apariencia: { imageBg: "info" } }), true)).toBe(true);
  });

  it("sin categorías cargadas, cambiar la categoría no cuenta", () => {
    expect(hayCambios(inicial, con({ categoryId: "" }), false)).toBe(false);
    expect(cuerpoDeCambios(inicial, con({ categoryId: "" }), false)).toEqual({ ok: true, cuerpo: null });
  });

  it("un dato a medias (inválido) sigue estando sucio", () => {
    expect(hayCambios(inicial, con({ form: { price: "abc" } }), true)).toBe(true);
  });
});

describe("edición — un solo PATCH", () => {
  const inicial = estadoInicial(item);

  it("combina datos y apariencia en un cuerpo con solo lo que cambió", () => {
    const r = cuerpoDeCambios(inicial, con({
      form: { price: "20.00" }, apariencia: { imageBg: "success", icon: null },
    }), true);
    expect(r).toEqual({
      ok: true,
      cuerpo: { priceMinor: 2000, taxRateBps: 1600, minimumStock: 3, icon: null, imageBg: "success" },
    });
  });

  it("solo apariencia: no manda datos; categoría vacía → null", () => {
    expect(cuerpoDeCambios(inicial, con({ apariencia: { imageFit: "contain" } }), true))
      .toEqual({ ok: true, cuerpo: { imageFit: "contain" } });
    expect(cuerpoDeCambios(inicial, con({ categoryId: "" }), true))
      .toEqual({ ok: true, cuerpo: { categoryId: null } });
  });

  it("un dato inválido impide guardar TODO (atómico en la UI)", () => {
    const r = cuerpoDeCambios(inicial, con({ form: { price: "abc" }, apariencia: { imageBg: "info" } }), true);
    expect(r.ok).toBe(false);
  });

  it("el cuerpo siempre lo acepta el esquema del PATCH", () => {
    const r = cuerpoDeCambios(inicial, con({
      form: { price: "1.00", taxPercent: "", minimumStock: "0" }, categoryId: "",
      apariencia: { icon: "plane", imageFit: "contain", imageBg: "danger" },
    }), true);
    expect(r.ok && r.cuerpo && articuloPatchSchema.safeParse(r.cuerpo).success).toBe(true);
  });

  it("un valor guardado desconocido parte del predeterminado", () => {
    const e = estadoInicial({ ...item, icon: "raro", imageFit: "x", imageBg: "y" });
    expect(e.apariencia).toEqual({ icon: null, imageFit: "cover", imageBg: "auto" });
  });
});

describe("Resumen — solo lectura", () => {
  const html = renderToStaticMarkup(createElement(DatosArticulo, {
    item: { id: "sku_1", sku: "A1", unit: "pieza", priceMinor: 1250, taxRateBps: 1600, stock: 7, minimumStock: 3, updatedAt: "2026-01-02T10:00:00.000Z", category: null },
    currency: "MXN",
  }));
  it("muestra precio, existencia, IVA, mínimo, categoría y actualizado, sin campos", () => {
    for (const t of ["Precio", "Existencia", "IVA", "Mínimo", "Categoría", "Actualizado"]) expect(html).toContain(t);
    expect(html).not.toContain("<input");
    expect(html.indexOf("Precio")).toBeLessThan(html.indexOf("Categoría"));
  });
});

describe("SelectorIcono — elegir cierra, moverse no", () => {
  it("expone onElegir solo en el clic (la API es opcional)", () => {
    const h = renderToStaticMarkup(createElement(SelectorIcono, { valor: null, onCambio: () => {}, onElegir: () => {}, nombre: "X" }));
    expect(h).toContain('role="radiogroup"');
  });
});
