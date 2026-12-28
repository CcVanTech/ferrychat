import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cuerpoDeCambios, errorDeServidor, estadoInicial, hayCambios, type EstadoEdicion } from "@/lib/inventario-edicion";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";
import { DatosArticulo } from "@/components/inventory/editar-articulo-inline";
import { SelectorIcono } from "@/components/inventory/selector-icono";
import { ControlesImagen } from "@/components/inventory/apariencia-articulo";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";

const item = {
  name: "Martillo", sku: "MAR-1",
  priceMinor: 12_50, taxRateBps: 1600, minimumStock: 3, categoryId: "icat_1",
  icon: "hammer", imageFit: "cover", imageBg: "auto",
};
type Cambio = {
  name?: string;
  sku?: string;
  categoryId?: string;
  apariencia?: Partial<EstadoEdicion["apariencia"]>;
  form?: Partial<EstadoEdicion["form"]>;
};
const con = (cambio: Cambio): EstadoEdicion => {
  const base = estadoInicial(item);
  return {
    ...base, categoryId: cambio.categoryId ?? base.categoryId,
    name: cambio.name ?? base.name, sku: cambio.sku ?? base.sku,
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
      form: { price: "1.00", iva: "", taxPercent: "", minimumStock: "0" }, categoryId: "",
      apariencia: { icon: "plane", imageFit: "contain", imageBg: "danger" },
    }), true);
    expect(r.ok && r.cuerpo && articuloPatchSchema.safeParse(r.cuerpo).success).toBe(true);
  });

  it("un valor guardado desconocido parte del predeterminado", () => {
    const e = estadoInicial({ ...item, icon: "raro", imageFit: "x", imageBg: "y" });
    expect(e.apariencia).toEqual({ icon: null, imageFit: "cover", imageBg: "auto" });
  });
});

describe("edición — nombre y SKU (F3c)", () => {
  const inicial = estadoInicial(item);

  it("cambiar nombre o SKU ensucia y viaja recortado en el mismo PATCH", () => {
    expect(hayCambios(inicial, con({ name: "Martillo 16 oz" }), true)).toBe(true);
    expect(hayCambios(inicial, con({ sku: "MAR-2" }), true)).toBe(true);
    expect(cuerpoDeCambios(inicial, con({ name: "  Martillo 16 oz ", sku: " MAR-2 ", form: { price: "30.00" } }), true))
      .toEqual({ ok: true, cuerpo: { name: "Martillo 16 oz", sku: "MAR-2", priceMinor: 3000, taxRateBps: 1600, minimumStock: 3 } });
  });

  it("los espacios de los extremos no son un cambio", () => {
    expect(hayCambios(inicial, con({ name: " Martillo ", sku: "MAR-1 " }), true)).toBe(false);
    expect(cuerpoDeCambios(inicial, con({ name: " Martillo " }), true)).toEqual({ ok: true, cuerpo: null });
  });

  it("vacío o demasiado largo se rechaza con su campo, sin guardar nada más", () => {
    expect(cuerpoDeCambios(inicial, con({ name: "   ", apariencia: { imageBg: "info" } }), true))
      .toEqual({ ok: false, campo: "name", mensaje: "El nombre no puede estar vacío." });
    expect(cuerpoDeCambios(inicial, con({ sku: "" }), true)).toMatchObject({ ok: false, campo: "sku" });
    expect(cuerpoDeCambios(inicial, con({ sku: "x".repeat(81) }), true)).toMatchObject({ ok: false, campo: "sku" });
    expect(cuerpoDeCambios(inicial, con({ name: "x".repeat(161) }), true)).toMatchObject({ ok: false, campo: "name" });
    expect(cuerpoDeCambios(inicial, con({ form: { price: "abc" } }), true)).toMatchObject({ ok: false, campo: "price" });
  });

  it("el cuerpo con nombre y SKU lo acepta el esquema del PATCH", () => {
    const r = cuerpoDeCambios(inicial, con({ name: "Otro", sku: "OTRO-1", apariencia: { imageBg: "#aabbcc" } }), true);
    expect(r.ok && r.cuerpo && articuloPatchSchema.safeParse(r.cuerpo).success).toBe(true);
  });

  it("errores del servidor con su campo: sku_duplicado queda junto al SKU", () => {
    expect(errorDeServidor("sku_duplicado")).toMatchObject({ campo: "sku" });
    expect(errorDeServidor("fondo_invalido")).toMatchObject({ campo: null });
    expect(errorDeServidor("otro")).toBeNull();
    expect(errorDeServidor(null)).toBeNull();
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

describe("Imagen — ícono dentro de la fila de foto (solo sin foto) y ajuste redondeado", () => {
  const articulo = (imageUrl: string | null) => ({
    id: "sku_1", sku: "A1", name: "Martillo", unit: "pieza", priceMinor: 100, taxRateBps: null, stock: 1,
    minimumStock: 0, active: true, updatedAt: "2026-01-02T10:00:00.000Z", imageUrl, category: null,
  });
  const valor = estadoInicial({ ...item, name: "Martillo", sku: "A1" }).apariencia;
  const html = (imageUrl: string | null, subiendo = false) => renderToStaticMarkup(createElement(ControlesImagen, {
    item: articulo(imageUrl), valor, onCambio: () => {}, onFotoCambio: () => {}, onFase: () => {}, subiendo,
  } as never));

  it("sin foto: botón «Ícono: …» junto a «Agregar foto»; no hay sección de ícono aparte", () => {
    const h = html(null);
    expect(h).toContain("Ícono: ");
    expect(h).toContain("Agregar foto");
    expect(h.match(/class="kicker"[^>]*>Ícono</g)).toBeNull();
  });

  it("con foto, o con una subiéndose, no se ofrece el ícono", () => {
    expect(html("/api/media/m1")).not.toContain("Ícono: ");
    expect(html(null, true)).not.toContain("Ícono: ");
    expect(html("/api/media/m1")).toContain("Cambiar foto");
  });

  it("el ajuste es una píldora completa, con nombre y tooltip claros", () => {
    const h = html("/api/media/m1");
    expect(h).toMatch(/role="radiogroup"[^>]*aria-label="Ajuste de la imagen"[^>]*class="[^"]*rounded-full/);
    expect(h).toContain('aria-label="Llenar el recuadro"');
    expect(h).toContain('title="Mostrar completa"');
    expect(h).toContain("h-9 w-9");
  });

  it("la vista previa es 4:3 como la tarjeta y no lleva borde interno (solo aro exterior)", () => {
    const h = renderToStaticMarkup(createElement(MiniaturaArticulo, {
      nombre: "X", tamano: "xl", imagenUrl: "/api/media/m1", className: "border-0 ring-1 ring-border",
      apariencia: { imageBg: "#336699", imageFit: "contain" },
    } as never));
    expect(h).toContain("aspect-[4/3]");
    expect(h).toContain("w-40");
    expect(h).toContain("border-0");
    expect(h).toContain("object-contain");
    expect(h).toContain("background-color:#336699");
  });
});
