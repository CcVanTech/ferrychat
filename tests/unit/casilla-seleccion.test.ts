import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clasesCasilla, SeleccionDeTarjeta, SeleccionEnEsquina } from "@/components/ui/casilla";
import { guardarSeleccionMultipleEn, leerSeleccionMultipleEn } from "@/lib/inventario-seleccion";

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
    expect(lista.match(/<SeleccionEnEsquina/g)?.length).toBe(1); // tarjetas
    expect(fuente("inbox/catalogo-tarjeta.tsx")).toContain("clasesCasilla(");
    expect(fuente("inbox/selector-articulo.tsx")).toContain("clasesCasilla(");
  });

  it("las tarjetas comparten un área real de 44×44, con la casilla de 22 px, arriba a la derecha", () => {
    const casilla = fuente("ui/casilla.tsx");
    expect(casilla).toMatch(/CLASE_AREA_SELECCION = "[^"]*h-\[var\(--area-seleccion\)\] w-\[var\(--area-seleccion\)\]/);
    expect(casilla).toContain('CLASE_ESQUINA = "absolute right-0.5 top-0.5"');
    expect(casilla).not.toContain("CLASE_SELECCION_SOBRE_IMAGEN");
    expect(casilla).toContain("<CasillaSeleccion enTarjeta");
    expect(fuente("lista/vista-conmutable.tsx")).toContain("<SeleccionEnEsquina");
    expect(fuente("orders/envios-tab.tsx")).toContain("<SeleccionEnEsquina");

    const catalogo = fuente("inbox/catalogo-tarjeta.tsx");
    const tarjeta = catalogo.slice(catalogo.indexOf("export function TarjetaCatalogo"), catalogo.indexOf("export function FilaCatalogo"));
    expect(tarjeta).toContain("className={CLASE_ESQUINA}");
    // La foto queda libre y el orden de Tab sigue al visual: nombre, casilla arriba a la derecha, stepper abajo.
    expect(tarjeta.indexOf("<MiniaturaArticulo")).toBeLessThan(tarjeta.indexOf("<CasillaCatalogo"));
    expect(tarjeta.indexOf("<CasillaCatalogo")).toBeLessThan(tarjeta.indexOf("<Stepper"));
    // El hueco de la casilla está siempre reservado (solo en las primeras líneas) y el borde es de 1 px.
    expect(tarjeta).toContain("float-right h-7 w-[calc(var(--area-seleccion)-14px)]");
    expect(tarjeta.indexOf("data-hueco-casilla")).toBeLessThan(tarjeta.indexOf("<TextoArticulo"));
    expect(tarjeta).not.toContain("border-2");
  });

  it("la casilla de esquina en reposo sigue en el DOM con su nombre, sin verse ni capturar el puntero, y aparece con el foco", () => {
    const html = (visible: boolean) => renderToStaticMarkup(
      createElement(SeleccionEnEsquina, { checked: false, visible, etiqueta: "Seleccionar X", onChange: () => {} }),
    );
    expect(html(false)).toContain('aria-label="Seleccionar X"');
    expect(html(false)).toContain('type="checkbox"');
    for (const c of ["pointer-events-none", "opacity-0", "has-[:focus-visible]:pointer-events-auto", "has-[:focus-visible]:opacity-100"]) {
      expect(html(false)).toContain(c);
    }
    expect(html(false)).not.toMatch(/tabindex|disabled=|[" ](?:hidden|invisible)[" ]/);
    expect(html(true)).not.toContain("pointer-events-none");
    expect(html(true)).toContain("absolute");
    expect(html(true)).toContain("h-[22px] w-[22px]");
  });

  it("`SeleccionDeTarjeta` no cambia: la consumen otras pantallas", () => {
    const html = renderToStaticMarkup(
      createElement(SeleccionDeTarjeta, { checked: false, etiqueta: "Seleccionar X", onChange: () => {}, className: "extra" }),
    );
    expect(html).toBe(
      '<label class="relative grid h-[var(--area-seleccion)] w-[var(--area-seleccion)] shrink-0 cursor-pointer place-items-center extra">'
      + '<span class="relative inline-grid place-items-center">'
      + '<input type="checkbox" aria-label="Seleccionar X" class="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"/>'
      + '<span aria-hidden="true" class="grid shrink-0 place-items-center border-[1.5px] h-[22px] w-[22px] rounded-[6px] border-border-strong bg-background text-transparent peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background peer-disabled:opacity-50"></span>'
      + '</span></label>',
    );
  });

  it("«⋮» y cámara: 32 px visibles, área de `--area-seleccion` y una ranura por botón (sin solaparse)", () => {
    const boton = fuente("ui/boton-puntos.ts");
    expect(boton).toContain("h-8 w-8");
    expect(boton).toContain("before:h-[var(--area-seleccion)] before:w-[var(--area-seleccion)]");
    const inventario = fuente("inventory/inventory-client.tsx");
    expect(inventario.match(/<span className=\{CLASE_RANURA_ESQUINA\}>/g)).toHaveLength(2);
    for (const rel of ["inventory/menu-fila.tsx", "orders/envio-partes.tsx"]) {
      expect(fuente(rel), rel).toContain("<EllipsisVertical");
      expect(fuente(rel), rel).not.toContain("MoreHorizontal");
    }
  });

  it("«Selección múltiple»: encendida por defecto y ante un valor corrupto o un almacén que falla", () => {
    const con = (valor: string | null) => leerSeleccionMultipleEn({ getItem: () => valor });
    expect([con(null), con("si"), con("{roto"), con("false"), con("no")]).toEqual([true, true, true, true, false]);
    expect(leerSeleccionMultipleEn({ getItem: () => { throw new Error("bloqueado"); } })).toBe(true);
    const guardado: string[] = [];
    const almacen = { setItem: (_k: string, v: string) => { guardado.push(v); } };
    guardarSeleccionMultipleEn(almacen, false);
    guardarSeleccionMultipleEn(almacen, true);
    expect(guardado).toEqual(["no", "si"]);
  });

  it("Inventario: un solo interruptor para Tarjetas y Tabla, solo para quien administra", () => {
    const inventario = fuente("inventory/inventory-client.tsx");
    expect(inventario).toContain('puedeAdministrar && seleccionMultiple && vista !== "lista"');
    expect(inventario).toContain("if (!conSeleccion) setSeleccion(new Set())");
    expect(inventario).toContain('permiteSeleccion={vista !== "lista"}');
    const lista = fuente("lista/vista-conmutable.tsx");
    expect(lista).toContain("alClicCuerpo(e, () => seleccion.onAlternar(id))");
    expect(lista).toContain("data-abierta={abierta}");
    // Un menú en portal no alterna la tarjeta desde la que se abrió.
    expect(fuente("lista/clic-cuerpo.ts")).toContain("!ev.currentTarget.contains(origen)");
  });

  it("el primer Escape limpia la selección sin cerrar el cajón, y «Cancelar» acompaña a «Quitar»", () => {
    for (const rel of ["inbox/panel-pedidos-nuevo.tsx", "inbox/panel-pedidos-detalle.tsx"]) {
      expect(fuente(rel), rel).toContain("useEscapeSinFoco(");
      expect(fuente(rel), rel).toContain("ev.nativeEvent.stopImmediatePropagation()");
      expect(fuente(rel), rel).toContain("onCancelar={cancelar}");
    }
    const escape = fuente("lista/use-escape-sin-foco.ts");
    expect(escape).toContain("e.stopPropagation()");
    expect(escape).toContain('window.addEventListener("keydown", alTeclear, true)');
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
