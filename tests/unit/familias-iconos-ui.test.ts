import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IconoFamilia } from "@/components/inventory/icono-familia";
import { Organizacion } from "@/components/inventory/organizacion";
import { SelectorFamilia } from "@/components/inventory/selector-familia";
import { SelectorIcono } from "@/components/inventory/selector-icono";
import { SelectorIconoFamilia } from "@/components/inventory/selector-icono-familia";
import { indexarFamilias, type FamiliaDto } from "@/lib/familias";
import { CLAVES_ICONO } from "@/lib/inventario-iconos";

const FAMILIAS: FamiliaDto[] = [
  { id: "f1", name: "Herramientas", parentId: null, icon: "hammer", itemCount: 2 },
  { id: "f2", name: "Eléctricas", parentId: "f1", icon: "👍", itemCount: 1 },
  { id: "f3", name: "Sin ícono", parentId: "f2", icon: null, itemCount: 0 },
];
const indice = indexarFamilias(FAMILIAS);

describe("096 — IconoFamilia decorativo y fallback", () => {
  it("pinta clave, emoji o carpeta neutra siempre aria-hidden", () => {
    const clave = renderToStaticMarkup(createElement(IconoFamilia, { icono: "hammer" }));
    expect(clave).toContain('aria-hidden="true"');
    expect(clave).toContain('data-icono-familia="icono"');
    expect(clave).toContain("<svg");

    const emoji = renderToStaticMarkup(createElement(IconoFamilia, { icono: "👍🏽" }));
    expect(emoji).toContain('aria-hidden="true"');
    expect(emoji).toContain('data-icono-familia="emoji"');
    expect(emoji).toContain("👍🏽");

    for (const raro of [null, undefined, "desconocido"]) {
      const h = renderToStaticMarkup(createElement(IconoFamilia, { icono: raro }));
      expect(h).toContain('aria-hidden="true"');
      expect(h).toContain('data-icono-familia="ninguno"');
    }
  });
});

describe("096 — SelectorIcono reutilizado sin romper Categorías", () => {
  it("por defecto conserva «Sin ícono»; con permitirSinIcono=false oculta solo esa opción", () => {
    const normal = renderToStaticMarkup(createElement(SelectorIcono, { valor: null, onCambio: () => {}, nombre: "Demo" }));
    expect((normal.match(/role="radio"/g) ?? []).length).toBe(CLAVES_ICONO.length + 1);
    expect(normal).toContain('aria-label="Sin ícono"');

    const familia = renderToStaticMarkup(createElement(SelectorIcono, {
      valor: null, onCambio: () => {}, nombre: "Demo", permitirSinIcono: false, descripcionSin: "Elige un ícono.",
    }));
    expect((familia.match(/role="radio"/g) ?? []).length).toBe(CLAVES_ICONO.length);
    expect(familia).not.toContain('aria-label="Sin ícono"');
    // Sin selección, la primera clave sigue siendo la parada de Tab del radiogroup.
    expect((familia.match(/tabindex="0"/g) ?? []).length).toBe(1);
  });
});

describe("096 — SelectorIconoFamilia: lista, emoji y sin ícono", () => {
  const pintar = (valor: string | null) => renderToStaticMarkup(createElement(SelectorIconoFamilia, {
    valor, onCambio: () => {}, nombre: "Herramientas", ariaLabelledBy: "icono",
  }));

  it("en modo lista reutiliza el selector de íconos con su etiqueta y sin duplicar «Sin ícono»", () => {
    const h = pintar("hammer");
    expect(h).toContain('aria-label="Tipo de ícono"');
    expect(h).toMatch(/aria-checked="true"[^>]*aria-label="Ícono de lista"|aria-label="Ícono de lista"[^>]*aria-checked="true"/);
    expect(h).toContain('aria-label="Martillo"');
    expect(h).toContain('aria-checked="true"');
    // La única opción «Sin ícono» es el modo; el selector de íconos no la repite.
    expect((h.match(/aria-label="Sin ícono"/g) ?? []).length).toBe(1);
  });

  it("en modo emoji ofrece búsqueda local, categorías y selección única accesible", () => {
    const h = pintar("👍");
    expect(h).toMatch(/aria-checked="true"[^>]*aria-label="Emoji"|aria-label="Emoji"[^>]*aria-checked="true"/);
    expect(h).toContain('aria-label="Buscar emojis"');
    expect(h).toContain('aria-label="Categorías de emojis"');
    expect(h).toContain('aria-label="Emoji: Pulgar arriba"');
    expect(h).toMatch(/aria-checked="true"[^>]*aria-label="Emoji: Pulgar arriba"|aria-label="Emoji: Pulgar arriba"[^>]*aria-checked="true"/);
    expect(h).toContain("Emoji elegido: Pulgar arriba.");
    expect(h).not.toContain('aria-label="Martillo"');
  });

  it("en modo sin ícono explica el fallback y no muestra selector de lista ni búsqueda", () => {
    const h = pintar(null);
    expect(h).toMatch(/aria-checked="true"[^>]*aria-label="Sin ícono"|aria-label="Sin ícono"[^>]*aria-checked="true"/);
    expect(h).toContain("carpeta neutra");
    expect(h).toContain('data-icono-familia="ninguno"');
    expect(h).not.toContain('aria-label="Buscar emojis"');
    expect(h).not.toContain('aria-label="Martillo"');
  });
});

describe("096 — árbol y selector de familia muestran el ícono sin reemplazar el nombre", () => {
  it("el árbol pinta el ícono junto al nombre y conserva el aria-label de la acción", () => {
    const h = renderToStaticMarkup(createElement(Organizacion, {
      vista: "organizacion", onVista: () => {}, categorias: null, indice, estado: "ok",
      puedeAdministrar: true, onRecargar: () => {}, onFiltrar: () => {},
    }));
    expect(h).toContain('data-icono-familia="icono"');
    expect(h).toContain('data-icono-familia="emoji"');
    expect(h).toContain('data-icono-familia="ninguno"');
    expect(h).toContain("👍");
    expect(h).toContain(">Herramientas<");
    expect(h).toContain(">Eléctricas<");
    expect(h).toContain(">Sin ícono<");
    expect(h).toContain('aria-label="Ver artículos de Herramientas"');
    expect(h).toContain('aria-label="Ver artículos de Herramientas › Eléctricas"');
    expect(h).toContain('aria-label="Ver artículos de Herramientas › Eléctricas › Sin ícono"');
    // Los íconos son decorativos: el nombre sigue en el texto del botón.
    expect(h).toMatch(/data-icono-familia="emoji"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-icono-familia="emoji"/);
  });

  it("SelectorFamilia pone emoji en la opción y dibuja el de lista o el fallback al lado del control", () => {
    const render = (value: string) => renderToStaticMarkup(createElement(SelectorFamilia, {
      id: "sel", indice, value, onCambio: () => {}, opciones: [{ valor: "", etiqueta: "Sin familia" }],
    }));
    const conEmoji = render("f2");
    expect(conEmoji).toMatch(/<option value="f2"[^>]*>👍 Herramientas › Eléctricas<\/option>/);
    expect(conEmoji).toContain("Herramientas › Eléctricas");
    expect(conEmoji).not.toContain('data-icono-familia="emoji"');

    const conClave = render("f1");
    expect(conClave).toContain('data-icono-familia="icono"');
    expect(conClave).toMatch(/<option value="f2">👍 Herramientas › Eléctricas<\/option>/);
    expect(conClave).toMatch(/<option value="f1"[^>]*>Herramientas<\/option>/);

    const sinIcono = render("f3");
    expect(sinIcono).toContain('data-icono-familia="ninguno"');
    expect(sinIcono).toContain("Herramientas › Eléctricas › Sin ícono");
  });
});
