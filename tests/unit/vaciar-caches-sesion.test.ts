import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * El login y el registro son componentes de cliente y el repo no tiene jsdom
 * ni testing-library: no se pueden montar. La lógica (vaciar las cachés) es
 * una sola llamada ya probada en cache-cliente.test.ts; aquí se fija que cada
 * pantalla la hace al montar y tras el éxito, antes de navegar.
 */
describe.each([
  ["src/app/(auth)/login/page.tsx", "signIn.email"],
  ["src/app/(auth)/register/register-form.tsx", "signUp.email"],
])("%s vacía las cachés del cliente", (ruta, llamada) => {
  const fuente = readFileSync(ruta, "utf8");

  it("al montar (sesión caducada sin cerrar sesión)", () => {
    expect(fuente).toMatch(/useEffect\(\(\) => \{\s*vaciarCachesCliente\(\);\s*\}, \[\]\)/);
  });

  it("tras autenticarse con éxito y antes de navegar", () => {
    const posLlamada = fuente.indexOf(llamada);
    const posVaciar = fuente.indexOf("vaciarCachesCliente();", fuente.indexOf("if (err)"));
    const posNavegar = Math.min(
      ...["window.location.assign", "router.push"]
        .map((s) => fuente.indexOf(s, posLlamada))
        .filter((n) => n >= 0),
    );
    expect(posLlamada).toBeGreaterThan(0);
    expect(posVaciar).toBeGreaterThan(posLlamada);
    expect(posVaciar).toBeLessThan(posNavegar);
  });
});
