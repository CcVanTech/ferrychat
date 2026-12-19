import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { RETRASO_FOCO_MS, RETRASO_HOVER_MS, retrasoTooltip } from "@/components/ui/tooltip";

describe("retardo del tooltip", () => {
  it("el foco de teclado es inmediato y el cursor espera ~400 ms", () => {
    expect(retrasoTooltip("foco")).toBe(RETRASO_FOCO_MS);
    expect(retrasoTooltip("foco")).toBe(0);
    expect(retrasoTooltip("hover")).toBe(RETRASO_HOVER_MS);
    expect(retrasoTooltip("hover")).toBe(400);
  });
});

/** Botones `<button …>…</button>` con su etiqueta de apertura (respeta `{…}` con `>` dentro). */
function botones(fuente: string): { attrs: string; interior: string; indice: number }[] {
  const salida: { attrs: string; interior: string; indice: number }[] = [];
  const re = /<button\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fuente))) {
    let i = m.index + 7;
    let llaves = 0;
    for (; i < fuente.length; i++) {
      const c = fuente[i];
      if (c === "{") llaves++;
      else if (c === "}") llaves--;
      else if (c === ">" && llaves === 0) break;
    }
    const cierre = fuente.indexOf("</button>", i);
    salida.push({ attrs: fuente.slice(m.index + 7, i), interior: fuente.slice(i + 1, cierre), indice: m.index });
  }
  return salida;
}

/** Sin texto visible: solo iconos (`<Icono … />`) y espacio. */
const soloIcono = (interior: string) =>
  interior.replace(/<[A-Z]\w*\b[^>]*\/>/g, "").replace(/<\w+[^>]*\/>/g, "").replace(/\{\s*\}/g, "").trim() === "";

function archivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? archivos(join(dir, e.name)) : /\.tsx$/.test(e.name) ? [join(dir, e.name)] : []);
}

describe("botones solo con icono", () => {
  const raiz = join(process.cwd(), "src/components");
  const todos = [...archivos(join(raiz, "inbox")), ...archivos(join(raiz, "ui"))];

  it("todo botón solo-icono lleva aria-label (o aria-labelledby)", () => {
    const sin: string[] = [];
    for (const f of todos) {
      const fuente = readFileSync(f, "utf8");
      for (const b of botones(fuente)) {
        if (soloIcono(b.interior) && !/aria-label(ledby)?=/.test(b.attrs)) sin.push(`${f}:${fuente.slice(0, b.indice).split("\n").length}`);
      }
    }
    expect(sin).toEqual([]);
  });

  it("los botones solo-icono del panel de pedidos llevan tooltip (aria-describedby)", () => {
    const panel = [
      "inbox/contact-panel.tsx", "inbox/menu-mas-panel.tsx", "inbox/panel-pedidos-detalle.tsx",
      "inbox/panel-pedidos-nuevo.tsx", "inbox/panel-pedidos-historial.tsx", "inbox/bandeja-pedido.tsx",
      "inbox/catalogo-articulos.tsx", "inbox/fila-lista-pedido.tsx", "inbox/boton-actualizar-inventario.tsx", "ui/stepper.tsx", "ui/popover-filtros.tsx",
    ];
    const sin: string[] = [];
    for (const rel of panel) {
      const fuente = readFileSync(join(raiz, rel), "utf8");
      for (const b of botones(fuente)) {
        if (soloIcono(b.interior) && !/aria-describedby=/.test(b.attrs)) sin.push(`${rel}:${fuente.slice(0, b.indice).split("\n").length}`);
      }
    }
    expect(sin).toEqual([]);
  });

  it("el texto del tooltip coincide con el aria-label en el panel de pedidos", () => {
    const fuente = readFileSync(join(raiz, "inbox/contact-panel.tsx"), "utf8");
    expect(fuente).toMatch(/<Tooltip texto="Ocultar panel">[\s\S]*aria-label="Ocultar panel"/);
    expect(fuente).toMatch(/<Tooltip texto="Nuevo pedido">[\s\S]*aria-label="Nuevo pedido"/);
  });
});
