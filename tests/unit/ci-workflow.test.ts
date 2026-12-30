import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// Estructura del CI y validación real de workflows con actionlint. La parte de
// actionlint solo corre si `ACTIONLINT_BIN` apunta a un binario ya descargado
// (la versión y el SHA-256 los fija scripts/validar-workflows.sh).
const RAIZ = resolve(__dirname, "../..");
const CI = readFileSync(join(RAIZ, ".github/workflows/ci.yml"), "utf8");
const VALIDAR = join(RAIZ, "scripts/validar-workflows.sh");
const ACTIONLINT = process.env.ACTIONLINT_BIN ?? "";
const sembrados: string[] = [];

afterAll(() => {
  for (const d of sembrados) rmSync(d, { recursive: true, force: true });
});

function seccion(nombre: string): string {
  const inicio = CI.indexOf(`\n  ${nombre}:\n`);
  if (inicio < 0) return "";
  const resto = CI.slice(inicio + 1);
  const fin = resto.slice(1).search(/\n  [a-z]+:\n/);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
}

describe("ci.yml: forma del flujo", () => {
  it("nombres visibles de jobs y pasos en inglés", () => {
    for (const nombre of ["name: Validation", "name: Types & Lint", "name: Tests", "name: Build", "name: Docker"]) {
      expect(CI).toContain(nombre);
    }
    const nombres = [...CI.matchAll(/^\s+- name: (.+)$/gm)].map((m) => m[1]);
    expect(nombres.length).toBeGreaterThan(5);
    for (const n of nombres) expect(n).not.toMatch(/[áéíóúñ¿¡]/);
  });

  it("Validation no instala pnpm ni dependencias y usa los scripts de decisión", () => {
    const v = seccion("validacion");
    expect(v).toContain("./scripts/revisar-secretos.sh");
    expect(v).toContain("./scripts/clasificar-cambios.sh");
    expect(v).toContain("./scripts/decidir-docker.sh");
    expect(v).not.toMatch(/pnpm/);
    expect(v).not.toContain("preparar");
  });

  it("fetch-depth 2 en PR (HEAD^1 es la base) y de historia completa en push", () => {
    expect(seccion("validacion")).toContain("fetch-depth: ${{ github.event_name == 'pull_request' && 2 || 0 }}");
  });

  it("Types & Lint y Build dependen de la clasificación; Tests siempre corre", () => {
    expect(seccion("lint")).toContain("needs.validacion.outputs.lint == 'true'");
    expect(seccion("build")).toContain("needs.validacion.outputs.build == 'true'");
    expect(seccion("pruebas")).not.toMatch(/\bif:/);
  });

  it("Tests levanta Postgres para que las pruebas de base efímera no se salten", () => {
    expect(seccion("pruebas")).toContain("image: postgres:16-alpine");
    expect(seccion("pruebas")).toContain("POSTGRES_PRUEBAS_URL:");
  });

  it("workflows: actionlint se corre solo si cambió un workflow", () => {
    expect(seccion("validacion")).toContain("steps.clasificar.outputs.workflows == 'true'");
    expect(seccion("validacion")).toContain("./scripts/validar-workflows.sh");
  });
});

describe("ci.yml: marca de Docker (hit, fallback, guardado)", () => {
  const v = () => seccion("validacion");
  const d = () => seccion("docker");

  it("la consulta de marca es solo lectura: restore con lookup-only y clave exacta", () => {
    const paso = v().slice(v().indexOf("uses: actions/cache/restore@v6"));
    expect(paso).toContain("lookup-only: true");
    expect(paso).toContain("key: docker-ok-${{ runner.os }}-${{ runner.arch }}-${{ steps.clasificar.outputs.fingerprint }}");
    expect(paso.slice(0, 400)).not.toContain("restore-keys");
    expect(v()).not.toContain("actions/cache@v6\n        with:\n          path: .docker-ok");
  });

  it("la consulta solo se hace con Docker requerido, corrida saltable y huella no vacía (si no, fallback a construir)", () => {
    const cond = v().slice(v().indexOf("name: Docker build marker (lookup)"), v().indexOf("uses: actions/cache/restore@v6"));
    expect(cond).toContain("steps.clasificar.outputs.docker == 'true'");
    expect(cond).toContain("steps.clasificar.outputs.saltable == 'true'");
    expect(cond).toContain("steps.clasificar.outputs.fingerprint != ''");
  });

  it("la decisión mira el hit y lo pasa al script que decide", () => {
    expect(v()).toContain("HIT: ${{ steps.marca.outputs.cache-hit }}");
    expect(v()).toContain("SALTABLE: ${{ steps.clasificar.outputs.saltable }}");
    expect(v()).toContain("docker_construir: ${{ steps.decidir.outputs.construir }}");
  });

  it("el job Docker no se lanza en hit: depende de docker_construir", () => {
    expect(d()).toContain("needs.validacion.outputs.docker_construir == 'true'");
  });

  it("la marca se guarda con cache/save solo tras éxito, y un fallo de guardado no tumba el job", () => {
    expect(d()).toContain("uses: actions/cache/save@v6");
    expect(d()).toMatch(/Save build marker[\s\S]*if: \$\{\{ success\(\) && needs\.validacion\.outputs\.fingerprint != '' \}\}/);
    expect(d()).toMatch(/uses: actions\/cache\/save@v6\n\s+continue-on-error: true/);
    expect(d()).toContain("path: .docker-ok");
  });

  it("la caché de BuildKit sigue siendo solo de lectura en PR y de escritura en main", () => {
    expect(d()).toContain("cache-to: ${{ github.ref == 'refs/heads/main'");
    expect(d()).toContain("cache-from: type=gha,scope=${{ runner.arch }}");
  });

  it("ninguna acción usa una rama flotante", () => {
    const usos = [...CI.matchAll(/uses: ([^\s]+)/g)].map((m) => m[1]);
    expect(usos.length).toBeGreaterThan(0);
    for (const u of usos) expect(u).toMatch(/@v\d+$|^\.\//);
  });
});

describe("actionlint fijado", () => {
  it.skipIf(!ACTIONLINT)("el workflow real del repo pasa actionlint", () => {
    const r = spawnSync("bash", [VALIDAR], {
      cwd: RAIZ,
      encoding: "utf8",
      env: { ...process.env, ACTIONLINT_BIN: ACTIONLINT },
    });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  });

  it.skipIf(!ACTIONLINT)("un workflow con una expresión inexistente falla", () => {
    const dir = mkdtempSync(join(tmpdir(), "ci-actionlint-"));
    sembrados.push(dir);
    spawnSync("git", ["init", "-q"], { cwd: dir });
    mkdirSync(join(dir, ".github/workflows"), { recursive: true });
    writeFileSync(
      join(dir, ".github/workflows/mal.yml"),
      "on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ${{ github.nope }}\n",
    );
    const r = spawnSync("bash", [VALIDAR], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, ACTIONLINT_BIN: ACTIONLINT },
    });
    expect(r.status).not.toBe(0);
  });

  it("el script verifica el SHA-256 antes de ejecutar y fija la versión", () => {
    const texto = readFileSync(VALIDAR, "utf8");
    expect(texto).toContain("shasum -a 256 -c -");
    expect(texto).toContain("no coincide");
    expect(texto).toMatch(/version=1\.7\.7/);
  });
});
