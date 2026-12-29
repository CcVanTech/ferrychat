import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Registro técnico seguro (docs/agents/registro.md, ADR 0010). Solo lee fuentes.

const RAIZ = path.resolve(import.meta.dirname, "..", "..");

/** Lista exacta: archivo → número de usos de `console` permitidos, con su motivo. */
const EXCEPCIONES: Record<string, number> = {
  // El módulo mismo: tres escrituras y la red de seguridad.
  "src/lib/log-seguro.ts": 3,
  // Navegador y solo en desarrollo: una clave de caché repetida (texto fijo).
  "src/lib/cache-cliente.ts": 1,
};

const FUENTES = readdirSync(path.join(RAIZ, "src"), { recursive: true })
  .map(String)
  .filter((r) => /\.(tsx?|m?js)$/.test(r))
  .map((r) => `src/${r.split(path.sep).join("/")}`)
  .map((ruta) => ({
    ruta,
    fuente: ts.createSourceFile(ruta, readFileSync(path.join(RAIZ, ruta), "utf8"), ts.ScriptTarget.Latest, true),
  }));

function recorrer(nodo: ts.Node, ver: (n: ts.Node) => void): void {
  ver(nodo);
  ts.forEachChild(nodo, (h) => recorrer(h, ver));
}

const esFijo = (n: ts.Expression): boolean => ts.isStringLiteralLike(n);

describe("consistencia del registro técnico", () => {
  it("nadie usa `console` fuera del módulo y la lista exacta (usa `log` de @/lib/log-seguro)", () => {
    const usos: Record<string, number> = {};
    for (const { ruta, fuente } of FUENTES) {
      recorrer(fuente, (n) => {
        // `Console` como tipo no cuenta: solo el identificador global.
        if (ts.isIdentifier(n) && n.text === "console") usos[ruta] = (usos[ruta] ?? 0) + 1;
      });
    }
    // En el módulo, el valor por defecto de `protegerConsola` no es una escritura.
    if (usos["src/lib/log-seguro.ts"]) usos["src/lib/log-seguro.ts"] -= 1;
    expect(usos).toEqual(EXCEPCIONES);
  });

  it("el área y el mensaje de `log.*` son textos fijos (lo variable va en datos)", () => {
    const malos: string[] = [];
    for (const { ruta, fuente } of FUENTES) {
      recorrer(fuente, (n) => {
        if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression)) return;
        if (n.expression.expression.getText() !== "log") return;
        const [area, mensaje] = n.arguments;
        // `recibirEvento` recibe su área («webhook», «ig»…) de la ruta que lo llama.
        const areaOk = area && (esFijo(area) || area.getText() === "etiqueta");
        if (!areaOk || !mensaje || !esFijo(mensaje)) {
          malos.push(`${ruta}:${fuente.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
        }
      });
    }
    expect(malos).toEqual([]);
  });

  it("`mensajeExterno` se pasa ya con huella (un id crudo saldría como ?)", () => {
    const malos = FUENTES.filter(({ fuente }) => /\bmensajeExterno: (?!huella\()[\w?.]+[ ,}\n]/.test(fuente.text))
      .map((f) => f.ruta)
      .filter((r) => r !== "src/server/registro/huella.ts" && r !== "src/lib/log-seguro.ts");
    expect(malos).toEqual([]);
  });
});
