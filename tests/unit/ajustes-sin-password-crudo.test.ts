import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guardián del ojo en los campos de secretos de Ajustes: todo campo donde se
 * teclea un token o una llave usa `PasswordInput` (ver
 * `src/components/ui/password-input.tsx`). Un `type="password"` crudo, o un
 * `"password"` armado a mano, deja el campo sin ojo.
 */
const AJUSTES = path.resolve(import.meta.dirname, "../../src/components/settings");

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx$/.test(nombre) ? [ruta] : [];
  });
}

describe("campos de contraseña en Ajustes", () => {
  it("ninguno usa type=\"password\" fuera de PasswordInput", () => {
    const infractores = archivos(AJUSTES).filter((ruta) =>
      /type=(?:"password"|\{[^}]*["']password["'])/.test(readFileSync(ruta, "utf8")),
    );
    expect(infractores.map((r) => path.relative(AJUSTES, r))).toEqual([]);
  });
});
