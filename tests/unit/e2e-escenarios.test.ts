import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ESCENARIOS,
  analizarEscenario,
  validarEscenarioDeCorrida,
} from "../../scripts/lib/e2e-escenarios.mjs";

const RAIZ = path.resolve(__dirname, "../..");

describe("escenarios E2E (--solo)", () => {
  it("acepta cada escenario documentado y sin argumentos corre completo", () => {
    for (const [guion, escenarios] of Object.entries(ESCENARIOS)) {
      expect(analizarEscenario(guion, [])).toEqual({ solo: null, error: null });
      for (const e of escenarios) {
        expect(analizarEscenario(guion, [`--solo=${e}`])).toEqual({ solo: e, error: null });
      }
    }
    expect(analizarEscenario("pedidos", ["--solo-cajones"]).solo).toBe("cajones");
  });

  it.each([
    ["pedidos", ["--solo=barr"]],
    ["pedidos", ["--sollo=barra"]],
    ["pedidos", ["--solo", "barra"]],
    ["pedidos", ["--solo="]],
    ["pedidos", ["--solo=barra", "--solo=seleccion"]],
    ["pedidos", ["--solo=filtros"]],
    ["envios", ["--solo-cajones"]],
    ["envios", ["filtros"]],
  ])("rechaza en %s los argumentos %j", (guion, args) => {
    const r = analizarEscenario(guion, args);
    expect(r.solo).toBeNull();
    expect(r.error).toBeTruthy();
  });

  it("no admite --solo sin interfaz", () => {
    expect(analizarEscenario("envios", ["--solo=filtros"], { sinUi: "1" }).error).toMatch(/navegador/);
  });

  it("el ejecutor rechaza --solo con varios guiones, --all, --fallidos, sin UI o guion sin escenarios", () => {
    const args = ["--solo=barra"];
    const lista = ["pedidos"];
    expect(validarEscenarioDeCorrida({ lista, args })).toBeNull();
    expect(validarEscenarioDeCorrida({ lista: ["pedidos", "envios"], args })).toMatch(/único guion/);
    expect(validarEscenarioDeCorrida({ lista, args, todos: true })).toMatch(/--all/);
    expect(validarEscenarioDeCorrida({ lista, args, fallidos: true })).toMatch(/--fallidos/);
    expect(validarEscenarioDeCorrida({ lista, args, sinUi: "1" })).toMatch(/navegador/);
    expect(validarEscenarioDeCorrida({ lista: ["familias"], args })).toMatch(/no tiene escenarios/);
    expect(validarEscenarioDeCorrida({ lista, args: ["--sollo=barra"] })).toMatch(/no válido/);
    // Sin escenarios pedidos, nada cambia para el resto.
    expect(validarEscenarioDeCorrida({ lista, args: [], sinUi: "1" })).toBeNull();
    expect(validarEscenarioDeCorrida({ lista: ["familias"], args: ["setup"] })).toBeNull();
  });

  it.each([
    ["scripts/run-e2e.mjs", ["pedidos", "--solo=barr"]],
    ["scripts/run-e2e.mjs", ["pedidos", "envios", "--solo=barra"]],
    ["scripts/run-e2e.mjs", ["envios", "--solo=filtros", "--sin-ui"]],
    ["scripts/run-e2e.mjs", ["--all", "--solo=barra"]],
  ])("%s %j sale con código 2 sin ejecutar nada", (archivo, args) => {
    const r = spawnSync(process.execPath, [archivo, ...args], { cwd: RAIZ, encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/No se ejecutó nada/);
  });
});
