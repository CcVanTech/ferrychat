import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guardarraíl del rebautizo: el código de la app no debe volver a decir
 * «Vocero» salvo en los identificadores que se conservan a propósito (el logo
 * «v», las claves de tema, el sitio vocerocrm.com, las cabeceras del despacho
 * y la ruta `/vocero/dispatch` del cerebro).
 *
 * Si este test se pone rojo: rebautiza la línea o, si de verdad es una
 * referencia legítima al upstream, añade su patrón a la guía y aquí. El mapeo
 * y los motivos están en `docs/rebrand-ferrychat.md`.
 */

const RAIZ = path.resolve(import.meta.dirname, "..", "..");
const SRC = path.join(RAIZ, "src");

/** Archivos que contienen identificadores permitidos: se saltan enteros. */
const PROTEGIDOS = new Set(
  [
    "lib/brand.ts",
    "lib/favicon.ts",
    "components/brand-mark.tsx",
    "server/app-icon.tsx",
    "app/(auth)/layout.tsx",
    "lib/temas.ts",
  ].map((p) => path.join(SRC, p)),
);

/** Lo único que puede sobrevivir con «vocero» dentro de `src/`. */
const PERMITIDO = [/x-vocero/i, /\/vocero\/dispatch/, /vocero\s*cloud/i, /vocerocrm/i];

const EXT = /\.(ts|tsx|css|json)$/;

function archivos(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...archivos(full));
    else if (EXT.test(entry)) out.push(full);
  }
  return out;
}

describe("marca: src/ no conserva «vocero» fuera de lo permitido", () => {
  it("ninguna línea de src/ menciona vocero salvo los identificadores protegidos", () => {
    const infractores: string[] = [];

    for (const file of archivos(SRC)) {
      if (PROTEGIDOS.has(file)) continue;
      const lineas = readFileSync(file, "utf8").split("\n");
      for (let i = 0; i < lineas.length; i++) {
        const linea = lineas[i] ?? "";
        if (!/vocero/i.test(linea)) continue;
        if (PERMITIDO.some((re) => re.test(linea))) continue;
        infractores.push(`${path.relative(RAIZ, file)}:${i + 1}`);
      }
    }

    expect(
      infractores,
      `Estas líneas de src/ siguen diciendo «vocero». Rebautízalas a FerryChat ` +
        `o, si es una referencia legítima al upstream, añade el patrón a ` +
        `docs/rebrand-ferrychat.md y a este test:\n` +
        infractores.map((f) => `  · ${f}`).join("\n"),
    ).toEqual([]);
  });
});
