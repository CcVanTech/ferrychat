import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { vistaPrevia } from "@/lib/vista-previa-articulo";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";

describe("vista previa — cadena foto → ícono → monograma", () => {
  it("la foto gana sobre el ícono", () => {
    expect(vistaPrevia({ imagenUrl: "/api/media/m1", icono: "hammer", nombre: "Martillo" }))
      .toEqual({ tipo: "foto", url: "/api/media/m1", ajuste: "cover", fondo: "auto" });
  });

  it("sin foto y con ícono conocido: el ícono", () => {
    const v = vistaPrevia({ imagenUrl: null, icono: "hammer", nombre: "Martillo" });
    expect(v.tipo).toBe("icono");
  });

  it("clave desconocida o sin ícono: monograma, sin lanzar", () => {
    expect(vistaPrevia({ icono: "no-existe", nombre: "Cable 12" }).tipo).toBe("monograma");
    expect(vistaPrevia({ icono: null, nombre: "Cable 12" }).tipo).toBe("monograma");
    expect(vistaPrevia({ icono: "", imagenUrl: "  ", nombre: "Cable 12" })).toMatchObject({ tipo: "monograma", iniciales: "CA" });
  });

  it("la paleta es estable por nombre", () => {
    const a = vistaPrevia({ icono: "tag", nombre: "Pintura" });
    const b = vistaPrevia({ icono: "tag", nombre: "  PINTURA " });
    expect(a).toMatchObject({ paleta: (b as { paleta: string }).paleta });
  });
});

describe("MiniaturaArticulo — marcado", () => {
  const html = (props: Record<string, unknown>) =>
    renderToStaticMarkup(createElement(MiniaturaArticulo, { nombre: "Martillo", tamano: "xs", ...props } as never));

  it("foto: <img>; ícono: <svg> sin <img>; monograma: iniciales", () => {
    expect(html({ imagenUrl: "/api/media/m1", icono: "hammer" })).toContain("<img");
    const conIcono = html({ icono: "hammer" });
    expect(conIcono).toContain("<svg");
    expect(conIcono).not.toContain("<img");
    expect(html({ icono: "clave-rara" })).toContain(">MA<");
    expect(html({})).toContain(">MA<");
  });

  it("es decorativa", () => {
    expect(html({ icono: "hammer" })).toContain('aria-hidden="true"');
  });
});
