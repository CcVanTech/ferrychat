import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Tarjetas de lista (`.tarjeta-lista`, globals.css): un solo contrato para los
 * items que se eligen en un listado (Envíos, Pedidos e Inventario). Estas
 * pruebas fijan QUIÉN la usa y QUIÉN no: los avisos, alertas, bandas y tarjetas
 * de estado no son items de lista y no deben heredar el hover ni la selección.
 */

const raiz = "src";
// Sin comentarios: un comentario puede nombrar la clase («.tarjeta-lista») y romper la lectura de reglas.
const css = readFileSync("src/app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta) : /\.(tsx?|css)$/.test(nombre) ? [ruta] : [];
  });
}

const usuarios = archivos(raiz)
  .filter((ruta) => ruta !== "src/app/globals.css" && readFileSync(ruta, "utf8").includes("tarjeta-lista"))
  .sort();

describe("tarjetas de lista: quién usa la clase", () => {
  it("solo los listados seleccionables la usan (Envíos y la vista de Pedidos/Inventario)", () => {
    expect(usuarios).toEqual([
      // spec 100: campañas y audiencias no se seleccionan, pero su tarjeta entera es pulsable y comparte el contrato.
      "src/components/campanas/audiencias.tsx",
      "src/components/campanas/lista-campanas.tsx",
      "src/components/campanas/tarjeta-contacto.tsx", // spec 100: contacto seleccionable
      "src/components/lista/vista-conmutable.tsx",
      "src/components/orders/envios-tab.tsx",
    ]);
  });

  it("las tarjetas de ALERTA, AVISO y ESTADO no la usan", () => {
    const alertas = [
      "src/components/esperando/aviso-esperando.tsx",
      "src/components/settings/esperando-card.tsx",
      "src/components/orders/alerta-saldos.tsx",
      "src/components/orders/aviso-deshacer.tsx",
      "src/components/ui/aviso-deshacer.tsx",
      "src/components/avisos/aviso-ia.tsx",
      "src/components/banda-sin-conexion.tsx",
      "src/components/agent/brain-status-card.tsx",
      "src/components/settings/entregas-card.tsx",
      "src/components/onboarding/onboarding-client.tsx",
    ];
    for (const ruta of alertas) {
      expect(readFileSync(ruta, "utf8"), ruta).not.toContain("tarjeta-lista");
    }
  });
});

describe("tarjetas de lista: el contrato no mueve nada", () => {
  // Hover, selección y foco cambian la pintura, no las medidas de la tarjeta.
  const bloques = [...css.matchAll(/\.tarjeta-lista[^{]*\{([^}]*)\}/g)].map((m) => m[1]!);

  it("ninguna regla cambia el grosor del borde ni el tamaño", () => {
    for (const cuerpo of bloques) {
      expect(cuerpo).not.toMatch(/border-width|border:|border-\w+-width|padding|margin|width|height|scale/);
    }
  });

  it("la selección tiene un anillo interior y tinte que el hover no tiene", () => {
    const seleccionada = css.slice(css.indexOf(".tarjeta-lista[data-seleccionada] {"));
    expect(seleccionada.slice(0, 300)).toMatch(/background-color:\s*var\(--accent-tint\)/);
    expect(seleccionada.slice(0, 300)).toMatch(/inset 0 0 0 1px var\(--accent\)/);
    const inicio = css.indexOf(".tarjeta-lista:hover {");
    const hover = css.slice(inicio, css.indexOf("}", inicio) + 1);
    expect(hover).not.toMatch(/accent-tint|inset/);
    expect(hover).toMatch(/background-color:\s*var\(--sobre-lista\)/);
  });

  it("tarjetas y filas de tabla comparten un solo color de hover, y la selección usa el tinte y la barra de 3 px", () => {
    expect(css.match(/--sobre-lista:\s*color-mix\(in srgb, var\(--accent-tint\) 50%, var\(--bg\)\);/g)).toHaveLength(1);
    expect(css).toMatch(/@media \(hover: hover\)\s*\{\s*\.fila-lista\[data-interactiva\]:hover\s*\{\s*background-color: var\(--sobre-lista\);/);
    expect(css).toMatch(/\.fila-lista\[data-seleccionada\],\s*\.fila-lista\[data-seleccionada\]:hover\s*\{\s*background-color: var\(--accent-tint\);/);
    expect(css).toMatch(/\.fila-lista\[data-seleccionada\] > td:first-child\s*\{\s*box-shadow: inset 3px 0 0 var\(--accent\);/);
    for (const ruta of ["src/components/lista/vista-conmutable.tsx", "src/components/orders/envios-tab.tsx"]) {
      expect(readFileSync(ruta, "utf8"), ruta).toContain("fila-lista");
    }
    // La celda fija de acciones hereda el fondo opaco de la fila.
    expect(readFileSync("src/components/lista/vista-conmutable.tsx", "utf8")).toContain("sticky right-0 z-[1] w-12 border-l bg-inherit");
  });

  it("el hover solo aplica con puntero y el movimiento respeta reduced-motion", () => {
    expect(css).toMatch(/@media \(hover: hover\)\s*\{\s*\.tarjeta-lista:hover/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.tarjeta-lista\s*\{\s*transition: none/);
  });

  it("el foco de la tarjeta o un control interno usa dos tonos del tema sin borrar la sombra del estado", () => {
    const foco = css.match(/\.tarjeta-lista:focus-visible,\s*\.tarjeta-lista:has\(:focus-visible\)\s*\{([^}]+)\}/)?.[1];
    expect(foco).toMatch(/outline:\s*2px solid var\(--text\);/);
    expect(foco).toMatch(/outline-offset:\s*2px;/);
    expect(foco).toMatch(/box-shadow:\s*0 0 0 2px var\(--bg\), var\(--sombra-estado-lista, 0 0 transparent\);/);
    expect(css).toMatch(/\.tarjeta-lista\s*\{[^}]+box-shadow:\s*var\(--sombra-estado-lista, none\);/);
    expect(css).toMatch(/\.tarjeta-lista\[data-seleccionada\]:hover\s*\{\s*--sombra-estado-lista:\s*inset 0 0 0 1px var\(--accent\), var\(--shadow-sm\);/);
  });
});
