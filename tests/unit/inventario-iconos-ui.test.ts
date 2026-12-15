import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CLAVES_ICONO, ETIQUETAS_ICONO, GRUPOS_ICONO } from "@/lib/inventario-iconos";
import { SelectorIcono } from "@/components/inventory/selector-icono";

describe("íconos — etiquetas y grupos para el selector", () => {
  it("cada clave tiene nombre en español, no vacío y sin repetir", () => {
    const nombres = CLAVES_ICONO.map((c) => ETIQUETAS_ICONO[c]);
    expect(nombres.every((n) => typeof n === "string" && n.trim().length > 0)).toBe(true);
    expect(new Set(nombres).size).toBe(CLAVES_ICONO.length);
    expect(Object.keys(ETIQUETAS_ICONO).sort()).toEqual([...CLAVES_ICONO].sort());
  });

  it("los grupos cubren cada clave exactamente una vez", () => {
    const todas = GRUPOS_ICONO.flatMap((g) => [...g.claves]);
    expect(todas.sort()).toEqual([...CLAVES_ICONO].sort());
  });
});

describe("SelectorIcono — marcado accesible", () => {
  const html = (valor: string | null) =>
    renderToStaticMarkup(createElement(SelectorIcono, { valor, onCambio: () => {}, nombre: "Eléctrico" }));

  it("es un radiogroup con 36 íconos + «Sin ícono», cada uno con nombre", () => {
    const h = html("hammer");
    expect(h).toContain('role="radiogroup"');
    expect((h.match(/role="radio"/g) ?? []).length).toBe(CLAVES_ICONO.length + 1);
    expect(h).toContain('aria-label="Sin ícono"');
    expect(h).toContain('aria-label="Martillo"');
  });

  it("solo la opción marcada entra en el orden de tabulación", () => {
    const h = html("hammer");
    expect((h.match(/tabindex="0"/g) ?? []).length).toBe(1);
    expect(h).toMatch(/aria-checked="true"[^>]*aria-label="Martillo"|aria-label="Martillo"[^>]*aria-checked="true"/);
    // Sin ícono marcado: la opción «Sin ícono» es la tabulable.
    const sin = html(null);
    expect((sin.match(/tabindex="0"/g) ?? []).length).toBe(1);
    expect(sin).toMatch(/aria-label="Sin ícono"[^>]*tabindex="0"|tabindex="0"[^>]*aria-label="Sin ícono"/);
  });

  it("una clave desconocida cuenta como «Sin ícono»", () => {
    expect(html("raro")).toMatch(/aria-checked="true"[^>]*aria-label="Sin ícono"|aria-label="Sin ícono"[^>]*aria-checked="true"/);
  });
});
