import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AJUSTES_IMAGEN, ETIQUETAS_AJUSTE, ETIQUETAS_FONDO, FONDOS_ARTICULO, FONDO_POR_DEFECTO, AJUSTE_IMAGEN_POR_DEFECTO,
  ajusteSeguro, aparienciaInvalida, clasesFondoFoto, fondoSeguro, paletaDeFondo,
} from "@/lib/inventario-apariencia";
import { CLASES_PALETA, PALETAS_MONOGRAMA, paletaDe } from "@/lib/monograma";
import { vistaPrevia } from "@/lib/vista-previa-articulo";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";
import { rechazoDePatch } from "@/server/orders/permisos";
import { SelectorIcono } from "@/components/inventory/selector-icono";
import { Pestanas } from "@/components/ui/pestanas";

describe("apariencia — listas cerradas y valores seguros", () => {
  it("el fondo son los tokens del monograma más «automático», todos con etiqueta", () => {
    expect([...FONDOS_ARTICULO]).toEqual(["auto", ...PALETAS_MONOGRAMA]);
    for (const f of FONDOS_ARTICULO) expect(ETIQUETAS_FONDO[f].trim().length).toBeGreaterThan(0);
    for (const a of AJUSTES_IMAGEN) expect(ETIQUETAS_AJUSTE[a].trim().length).toBeGreaterThan(0);
  });

  it("los predeterminados no cambian lo existente: cover + automático", () => {
    expect(AJUSTE_IMAGEN_POR_DEFECTO).toBe("cover");
    expect(FONDO_POR_DEFECTO).toBe("auto");
    expect(ajusteSeguro(undefined)).toBe("cover");
    expect(ajusteSeguro("raro")).toBe("cover");
    expect(fondoSeguro(null)).toBe("auto");
    expect(fondoSeguro("#FF0000")).toBe("auto");
    expect(fondoSeguro("#fff")).toBe("auto");
    expect(fondoSeguro("rojo")).toBe("auto");
    expect(ajusteSeguro("contain")).toBe("contain");
    expect(fondoSeguro("success")).toBe("success");
    expect(fondoSeguro("#ff0000")).toBe("#ff0000");
  });

  it("automático = paleta estable del nombre; un fondo elegido la pisa", () => {
    expect(paletaDeFondo("auto", "Martillo")).toBe(paletaDe("Martillo"));
    expect(paletaDeFondo(undefined, "Martillo")).toBe(paletaDe("Martillo"));
    expect(paletaDeFondo("danger", "Martillo")).toBe("danger");
  });

  it("el fondo detrás de la foto usa solo clases de tokens (sin hex ni blanco fijo)", () => {
    expect(clasesFondoFoto("auto")).toBe("border-border bg-secondary");
    for (const f of FONDOS_ARTICULO) {
      const clases = clasesFondoFoto(f);
      expect(clases).not.toMatch(/#|text-white|bg-white/);
    }
    expect(clasesFondoFoto("info")).toBe(CLASES_PALETA.info);
  });
});

describe("aparienciaInvalida — códigos tipados", () => {
  it("sin campos o con valores de las listas: válido", () => {
    expect(aparienciaInvalida({})).toBeNull();
    expect(aparienciaInvalida({ icon: "hammer", imageFit: "contain", imageBg: "warning" })).toBeNull();
    expect(aparienciaInvalida({ imageBg: "#a1b2c3" })).toBeNull();
    expect(aparienciaInvalida({ icon: null })).toBeNull();
  });

  it("clave fuera de lista → código del campo", () => {
    expect(aparienciaInvalida({ icon: "no-existe" })).toBe("icono_invalido");
    expect(aparienciaInvalida({ icon: "HAMMER" })).toBe("icono_invalido");
    expect(aparienciaInvalida({ imageFit: "stretch" })).toBe("ajuste_invalido");
    expect(aparienciaInvalida({ imageBg: "#fff" })).toBe("fondo_invalido");
    expect(aparienciaInvalida({ imageBg: "#FFAA00" })).toBe("fondo_invalido");
    expect(aparienciaInvalida({ imageBg: "#ffaa0" })).toBe("fondo_invalido");
    expect(aparienciaInvalida({ imageBg: "#ffaa000" })).toBe("fondo_invalido");
    expect(aparienciaInvalida({ imageBg: "#gggggg" })).toBe("fondo_invalido");
    expect(aparienciaInvalida({ imageBg: "url(x)" })).toBe("fondo_invalido");
    expect(aparienciaInvalida({ imageBg: "constructor" })).toBe("fondo_invalido");
  });
});

describe("PATCH de artículo — apariencia", () => {
  it("acepta icon (incluso null), imageFit e imageBg", () => {
    expect(articuloPatchSchema.safeParse({ icon: "plane" }).success).toBe(true);
    expect(articuloPatchSchema.safeParse({ icon: null }).success).toBe(true);
    expect(articuloPatchSchema.safeParse({ imageFit: "contain", imageBg: "brand" }).success).toBe(true);
  });

  it("nombre y SKU (F3c): se recortan, no pueden quedar vacíos y respetan los topes del alta", () => {
    expect(articuloPatchSchema.parse({ name: "  Martillo  ", sku: " MAR-1 " })).toEqual({ name: "Martillo", sku: "MAR-1" });
    expect(articuloPatchSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ sku: "" }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ name: "x".repeat(161) }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ sku: "x".repeat(81) }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ name: "x".repeat(160), sku: "x".repeat(80) }).success).toBe(true);
  });

  it("renombrar es de cualquier miembro (no exige administrador)", () => {
    expect(rechazoDePatch("member", articuloPatchSchema.parse({ name: "Nuevo", sku: "NUEVO-1" }))).toBeNull();
  });

  it("sigue siendo estricto y exige al menos un campo", () => {
    expect(articuloPatchSchema.safeParse({ color: "red" }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({}).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ icon: "" }).success).toBe(false);
  });

  it("la apariencia es de cualquier miembro (no exige administrador)", () => {
    const patch = articuloPatchSchema.parse({ icon: "tag", imageFit: "contain", imageBg: "neutral" });
    expect(rechazoDePatch("member", patch)).toBeNull();
  });
});

describe("vista previa — cadena foto → ícono del artículo → ícono de la categoría → monograma", () => {
  it("el ícono del artículo gana al de la categoría", () => {
    expect(vistaPrevia({ iconoArticulo: "plane", icono: "hammer", nombre: "X" })).toMatchObject({ tipo: "icono", clave: "plane" });
  });

  it("sin ícono propio (o desconocido) cae al de la categoría y luego al monograma", () => {
    expect(vistaPrevia({ iconoArticulo: null, icono: "hammer", nombre: "X" })).toMatchObject({ tipo: "icono", clave: "hammer" });
    expect(vistaPrevia({ iconoArticulo: "raro", icono: "hammer", nombre: "X" })).toMatchObject({ tipo: "icono", clave: "hammer" });
    expect(vistaPrevia({ iconoArticulo: "raro", icono: "raro", nombre: "Cable 12" }).tipo).toBe("monograma");
  });

  it("la foto gana a todo y lleva su ajuste y fondo (con valores seguros)", () => {
    expect(vistaPrevia({ imagenUrl: "/api/media/m1", iconoArticulo: "plane", nombre: "X", ajuste: "contain", fondo: "info" }))
      .toEqual({ tipo: "foto", url: "/api/media/m1", ajuste: "contain", fondo: "info" });
    expect(vistaPrevia({ imagenUrl: "/api/media/m1", nombre: "X", ajuste: "raro", fondo: "raro" }))
      .toMatchObject({ ajuste: "cover", fondo: "auto" });
  });

  it("el fondo elegido colorea el mosaico del ícono y del monograma", () => {
    expect(vistaPrevia({ iconoArticulo: "plane", nombre: "X", fondo: "warning" })).toMatchObject({ paleta: "warning" });
    expect(vistaPrevia({ nombre: "X", fondo: "success" })).toMatchObject({ paleta: "success" });
    expect(vistaPrevia({ nombre: "X" })).toMatchObject({ paleta: paletaDe("X") });
  });
});

describe("MiniaturaArticulo — apariencia en el marcado", () => {
  const html = (props: Record<string, unknown>) =>
    renderToStaticMarkup(createElement(MiniaturaArticulo, { nombre: "Martillo", tamano: "xs", ...props } as never));

  it("foto: cover por defecto; contain y fondo si se piden", () => {
    const base = html({ imagenUrl: "/api/media/m1" });
    expect(base).toContain("object-cover");
    expect(base).toContain("bg-secondary");
    const completa = html({ imagenUrl: "/api/media/m1", apariencia: { imageFit: "contain", imageBg: "success" } });
    expect(completa).toContain("object-contain");
    expect(completa).not.toContain("object-cover");
    expect(completa).toContain(CLASES_PALETA.success);
  });

  it("sin foto: ícono propio sobre el fondo elegido; sin apariencia no cambia nada", () => {
    const propio = html({ icono: "hammer", apariencia: { icon: "plane", imageBg: "danger" } });
    expect(propio).toContain("<svg");
    expect(propio).toContain("lucide-plane");
    expect(propio).toContain(CLASES_PALETA.danger);
    const heredado = html({ icono: "hammer", apariencia: { icon: null, imageFit: "cover", imageBg: "auto" } });
    expect(heredado).toContain("lucide-hammer");
    expect(heredado).toBe(html({ icono: "hammer" }));
  });
});

describe("SelectorIcono reutilizable — textos configurables", () => {
  it("por artículo: «Usar el de la categoría» en lugar de «Sin ícono»", () => {
    const h = renderToStaticMarkup(createElement(SelectorIcono, {
      valor: null, onCambio: () => {}, nombre: "Martillo", ariaLabel: "Ícono del artículo",
      textoSin: "Usar el de la categoría", descripcionSin: "Se usa el de su categoría.",
    }));
    expect(h).toContain('aria-label="Usar el de la categoría"');
    expect(h).toContain('aria-label="Ícono del artículo"');
    expect(h).not.toContain('aria-label="Sin ícono"');
  });
});

describe("Pestanas — accesibilidad", () => {
  const html = renderToStaticMarkup(createElement(Pestanas, {
    etiqueta: "Secciones del artículo", activa: "editar", onCambio: () => {},
    pestanas: [
      { id: "resumen", etiqueta: "Resumen", contenido: "uno" },
      { id: "editar", etiqueta: "Editar", contenido: "dos" },
      { id: "historial", etiqueta: "Historial", contenido: "tres" },
    ],
  } as never));

  it("tablist, tabs y tabpanels enlazados; solo la activa entra en el orden de tabulación", () => {
    expect(html).toContain('role="tablist"');
    expect((html.match(/role="tab"/g) ?? []).length).toBe(3);
    expect((html.match(/role="tabpanel"/g) ?? []).length).toBe(3);
    expect((html.match(/aria-selected="true"/g) ?? []).length).toBe(1);
    expect((html.match(/tabindex="0"/g) ?? []).length).toBe(1);
    expect((html.match(/tabindex="-1"/g) ?? []).length).toBe(2);
    expect(html).toMatch(/aria-controls="[^"]+-panel-editar"/);
    expect(html).toMatch(/aria-labelledby="[^"]+-tab-editar"/);
  });

  it("solo el panel activo está visible y los no visitados no se montan", () => {
    expect((html.match(/hidden=""/g) ?? []).length).toBe(2);
    expect(html).toContain("dos");
    expect(html).not.toContain(">uno<");
    expect(html).not.toContain(">tres<");
  });
});
