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
  // Hover, selección y foco cambian color y sombra; el grosor y las medidas no.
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
  });

  it("el hover solo aplica con puntero y el movimiento respeta reduced-motion", () => {
    expect(css).toMatch(/@media \(hover: hover\)\s*\{\s*\.tarjeta-lista:hover/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.tarjeta-lista\s*\{\s*transition: none/);
  });
});
