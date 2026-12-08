import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * La tarjeta del login con Alto contraste debe dibujar UN solo contorno.
 *
 * `.tarjeta::after` pinta --contorno-tarjeta (1.5 px negro en Alto contraste)
 * y `Card` trae su propio borde de 1 px. Sin la regla de `tarjeta-login`, los
 * dos se sumaban y el login se veía con doble borde. Esta prueba fija las tres
 * piezas que lo evitan: la clase en la tarjeta del login, la regla que quita el
 * borde propio solo en Alto contraste, y que el contorno siga siendo el de
 * `.tarjeta::after`.
 */

const raiz = resolve(__dirname, "../..");
const css = readFileSync(resolve(raiz, "src/app/globals.css"), "utf8");
const login = readFileSync(resolve(raiz, "src/app/(auth)/login/page.tsx"), "utf8");

describe("tarjeta del login en Alto contraste", () => {
  it("la tarjeta del login lleva la clase tarjeta-login junto a tarjeta", () => {
    expect(login).toMatch(/<Card className="tarjeta tarjeta-login[ "]/);
  });

  it("la regla quita el borde propio solo bajo data-tema=alto-contraste", () => {
    const regla = css.match(
      /:root:root\[data-tema="alto-contraste"\] \.tarjeta-login\s*\{([^}]*)\}/
    );
    expect(regla, "falta la regla de .tarjeta-login en Alto contraste").not.toBeNull();
    expect(regla![1]).toMatch(/border-width:\s*0\s*;/);
  });

  it("la regla no toca claro ni oscuro (no hay .tarjeta-login fuera de Alto contraste)", () => {
    const apariciones = css.match(/\.tarjeta-login/g) ?? [];
    expect(apariciones).toHaveLength(1);
  });

  it("el contorno sigue viniendo de .tarjeta::after", () => {
    expect(css).toMatch(/\.tarjeta::after\s*\{[^}]*border:\s*var\(--contorno-tarjeta\)/);
  });
});
