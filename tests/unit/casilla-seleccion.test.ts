import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clasesCasilla } from "@/components/ui/casilla";

const fuente = (rel: string) => readFileSync(join(process.cwd(), "src/components", rel), "utf8");

describe("casilla de selección estándar", () => {
  it("es cuadrada con esquinas redondeadas: 18 px en filas y 22 px con sombra en tarjetas, nunca circular", () => {
    const fila = clasesCasilla(false);
    const tarjeta = clasesCasilla(false, true);
    expect(fila).toContain("h-[18px]");
    expect(fila).toContain("rounded-[5px]");
    expect(tarjeta).toContain("h-[22px]");
    expect(tarjeta).toContain("rounded-[6px]");
    expect(tarjeta).not.toContain("shadow"); // sin sombra
    for (const c of [fila, tarjeta, clasesCasilla(true), clasesCasilla(true, true)]) {
      expect(c).not.toContain("rounded-full");
      expect(c).toContain("border-[1.5px]");
    }
  });

  it("el radio es siempre un valor en px: `rounded-md`/`lg`/`full` se acotan al 50 % y la casilla se ve circular", () => {
    // En este proyecto `md` = var(--radius) = 14 px: en una casilla de 22 px (tarjeta de la vista Cómoda) daba un círculo.
    const radios = (texto: string) => texto.match(/\brounded(?:-[\w[\]./%]+)?/g) ?? [];
    for (const c of [clasesCasilla(false), clasesCasilla(true), clasesCasilla(false, true), clasesCasilla(true, true)]) {
      for (const r of radios(c)) expect(r).toMatch(/^rounded-\[(5|6)px\]$/);
    }
    const catalogo = fuente("inbox/catalogo-tarjeta.tsx");
    const botonCasilla = catalogo.slice(catalogo.indexOf("export function CasillaCatalogo"), catalogo.indexOf("export function ChipCatalogo"));
    expect(radios(botonCasilla)).toEqual([]); // el botón no añade radios propios: solo `clasesCasilla`
    const casilla = fuente("ui/casilla.tsx");
    const sinComentarios = casilla.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const r of radios(sinComentarios)) expect(r).toMatch(/^rounded-\[(5|6)px\]$/);
  });

  it("ningún uso de la casilla sobrescribe su radio por `className` (tarjetas y filas del flujo)", () => {
    for (const rel of ["inbox/catalogo-tarjeta.tsx", "inbox/fila-lista-pedido.tsx", "inbox/renglones-pedido.tsx", "inbox/catalogo-articulos.tsx"]) {
      for (const uso of fuente(rel).match(/<CasillaCatalogo[\s\S]*?\/>/g) ?? []) expect(uso).not.toMatch(/rounded/);
    }
  });

  it("marcada = fondo primario con texto del token (sin blanco fijo)", () => {
    const c = clasesCasilla(true);
    expect(c).toContain("bg-primary");
    expect(c).toContain("text-primary-foreground");
    expect(c).not.toMatch(/text-white|#[0-9a-f]{3,6}/i);
  });

  it("las listas del flujo usan la casilla compartida y no checkboxes nativos con accent-primary", () => {
    const lista = fuente("lista/vista-conmutable.tsx");
    expect(lista).not.toContain('type="checkbox"');
    expect(lista).not.toContain("accent-primary");
    expect(lista.match(/<CasillaSeleccion/g)?.length).toBe(2); // filas y casilla maestra
    expect(lista.match(/<SeleccionDeTarjeta/g)?.length).toBe(1); // tarjetas
    expect(fuente("inbox/catalogo-tarjeta.tsx")).toContain("clasesCasilla(");
    expect(fuente("inbox/selector-articulo.tsx")).toContain("clasesCasilla(");
  });

  it("las tarjetas comparten un área real de 44×44, con la casilla de 22 px, arriba a la izquierda", () => {
    const casilla = fuente("ui/casilla.tsx");
    expect(casilla).toMatch(/CLASE_AREA_SELECCION = "[^"]*h-\[var\(--area-seleccion\)\] w-\[var\(--area-seleccion\)\]/);
    expect(casilla).toMatch(/CLASE_SELECCION_SOBRE_IMAGEN =\s*"absolute left-0\.5 top-0\.5 /);
    expect(casilla).toContain("<CasillaSeleccion enTarjeta");
    expect(fuente("lista/vista-conmutable.tsx")).toContain("className={CLASE_SELECCION_SOBRE_IMAGEN}");
    expect(fuente("orders/envios-tab.tsx")).toContain("<SeleccionDeTarjeta");

    const catalogo = fuente("inbox/catalogo-tarjeta.tsx");
    const tarjeta = catalogo.slice(catalogo.indexOf("export function TarjetaCatalogo"), catalogo.indexOf("export function FilaCatalogo"));
    expect(tarjeta).toContain("className={CLASE_SELECCION_SOBRE_IMAGEN}");
    expect(tarjeta).not.toContain("float-right");
    // Primera en el DOM: el orden de Tab sigue al visual.
    expect(tarjeta.indexOf("<CasillaCatalogo")).toBeLessThan(tarjeta.indexOf("<MiniaturaArticulo"));
    expect(tarjeta.indexOf("<CasillaCatalogo")).toBeLessThan(tarjeta.indexOf("<Stepper"));
  });

  it("el área de tarjeta mide ≥ 44 px en pantalla en todas las escalas de la app", () => {
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toContain("--area-seleccion: 44px;");
    expect(css).toMatch(/\.app-escala \{[^}]*--area-seleccion: calc\(44px \/ min\(var\(--escala\), 1\) \+ 0\.02px\);/);
  });

  it("en la vista Lista (catálogo y cajón) la casilla va a la derecha, después del precio/total", () => {
    const tarjeta = fuente("inbox/catalogo-tarjeta.tsx");
    const fila = tarjeta.slice(tarjeta.indexOf("export function FilaCatalogo"));
    expect(fila.indexOf("{precio}")).toBeLessThan(fila.indexOf("<CasillaCatalogo"));
    const cajon = fuente("inbox/fila-lista-pedido.tsx");
    expect(cajon.indexOf("Sin precio")).toBeLessThan(cajon.indexOf("<CasillaCatalogo"));
  });
});
