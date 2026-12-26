import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// Clasificación de cambios del CI (scripts/clasificar-cambios.sh): matriz de
// casos reales en repos git temporales. Sin red ni base de datos.
const SCRIPT = resolve(__dirname, "../../scripts/clasificar-cambios.sh");
const sembrados: string[] = [];
const CERO = "0".repeat(40);

afterAll(() => {
  for (const d of sembrados) rmSync(d, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

function escribir(dir: string, rel: string, contenido: string): void {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), contenido);
}

function confirmar(dir: string, msg: string): string {
  git(dir, "add", "-A");
  git(dir, "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", msg);
  return git(dir, "rev-parse", "HEAD");
}

// Base común: un repo con el árbol que la matriz toca.
function baseRepo(): { dir: string; base: string } {
  const dir = mkdtempSync(join(tmpdir(), "ci-clasificar-"));
  sembrados.push(dir);
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "t@t.t");
  git(dir, "config", "user.name", "t");
  escribir(dir, "package.json", "{}");
  escribir(dir, "pnpm-lock.yaml", "lock");
  escribir(dir, "drizzle/0000.sql", "select 1;");
  escribir(dir, "drizzle/meta/_journal.json", "{}");
  escribir(dir, "Dockerfile", "FROM node");
  escribir(dir, ".dockerignore", "node_modules");
  escribir(dir, "src/a.ts", "export const a = 1;");
  escribir(dir, "docs/openapi.json", "{}");
  escribir(dir, "docs/guia.md", "# guía");
  escribir(dir, "README.md", "# r");
  escribir(dir, "specs/001/spec.md", "# s");
  escribir(dir, "tests/unit/a.test.ts", "test");
  escribir(dir, ".github/workflows/ci.yml", "name: CI");
  escribir(dir, "scripts/migrate.mjs", "x");
  escribir(dir, "scripts/revisar-secretos.sh", "echo");
  const base = confirmar(dir, "base");
  return { dir, base };
}

type Salida = Record<string, string>;

function clasificar(dir: string, args: string[], env: Record<string, string> = {}): { salida: Salida; status: number | null; stderr: string } {
  // Entorno mínimo a propósito: en CI hay GITHUB_* que cambiarían la lógica.
  const entorno: NodeJS.ProcessEnv = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", NODE_ENV: "test", ...env };
  const r = spawnSync("bash", [SCRIPT, ...args], { cwd: dir, encoding: "utf8", env: entorno });
  const salida: Salida = {};
  for (const linea of (r.stdout ?? "").split("\n")) {
    const i = linea.indexOf("=");
    if (i > 0) salida[linea.slice(0, i)] = linea.slice(i + 1);
  }
  return { salida, status: r.status, stderr: r.stderr ?? "" };
}

// Aplica un cambio sobre la base, confirma y clasifica base..HEAD.
function escenario(cambio: (dir: string) => void): { salida: Salida; dir: string; base: string } {
  const { dir, base } = baseRepo();
  cambio(dir);
  confirmar(dir, "cambio");
  const { salida } = clasificar(dir, ["--base", base]);
  return { salida, dir, base };
}

const sinCompletar = (s: Salida) => ({
  lint: s.lint,
  build: s.build,
  docker: s.docker,
  solo_docs: s.solo_docs,
  workflows: s.workflows,
});

describe("clasificar-cambios: matriz de casos", () => {
  it("solo documentación no corre lint, build ni Docker, pero sí pruebas", () => {
    const { salida } = escenario((d) => {
      escribir(d, "README.md", "# nuevo");
      escribir(d, "docs/guia.md", "# nueva");
      escribir(d, "specs/001/spec.md", "# nueva");
    });
    expect(salida).toMatchObject({ completo: "false", solo_docs: "true", lint: "false", build: "false", docker: "false", pruebas: "true" });
  });

  it("docs/openapi.json NO es documentación inocua: lint y build, no Docker", () => {
    const { salida } = escenario((d) => escribir(d, "docs/openapi.json", '{"x":1}'));
    expect(sinCompletar(salida)).toEqual({ lint: "true", build: "true", docker: "false", solo_docs: "false", workflows: "false" });
  });

  it("código de la app corre lint y build sin Docker", () => {
    const { salida } = escenario((d) => escribir(d, "src/a.ts", "export const a = 2;"));
    expect(sinCompletar(salida)).toEqual({ lint: "true", build: "true", docker: "false", solo_docs: "false", workflows: "false" });
  });

  it("solo pruebas corre tipos y lint, sin build ni Docker", () => {
    const { salida } = escenario((d) => escribir(d, "tests/unit/a.test.ts", "test 2"));
    expect(sinCompletar(salida)).toEqual({ lint: "true", build: "false", docker: "false", solo_docs: "false", workflows: "false" });
  });

  it.each([
    ["SQL de drizzle", (d: string) => escribir(d, "drizzle/0001.sql", "select 2;")],
    ["journal de drizzle", (d: string) => escribir(d, "drizzle/meta/_journal.json", '{"v":1}')],
    ["package.json", (d: string) => escribir(d, "package.json", '{"x":1}')],
    ["pnpm-lock.yaml", (d: string) => escribir(d, "pnpm-lock.yaml", "lock2")],
    ["script de migración de la imagen", (d: string) => escribir(d, "scripts/migrate.mjs", "y")],
    ["CLI del agente empaquetado en la imagen", (d: string) => escribir(d, "scripts/agente-ia.ts", "y")],
  ])("insumo de imagen (%s) corre Docker y todos los gates de código", (_nombre, cambio) => {
    const { salida } = escenario(cambio);
    expect(sinCompletar(salida)).toEqual({ lint: "true", build: "true", docker: "true", solo_docs: "false", workflows: "false" });
  });

  it("solo Dockerfile corre Docker y nada más de código", () => {
    const { salida } = escenario((d) => escribir(d, "Dockerfile", "FROM node:22"));
    expect(sinCompletar(salida)).toEqual({ lint: "false", build: "false", docker: "true", solo_docs: "false", workflows: "false" });
  });

  it("solo .dockerignore corre Docker y nada más de código", () => {
    const { salida } = escenario((d) => escribir(d, ".dockerignore", "node_modules\n.git"));
    expect(sinCompletar(salida)).toEqual({ lint: "false", build: "false", docker: "true", solo_docs: "false", workflows: "false" });
  });

  it("solo workflows: actionlint y pruebas, sin lint TS ni build, y nunca Docker", () => {
    const { salida } = escenario((d) => escribir(d, ".github/workflows/ci.yml", "name: CI 2"));
    expect(sinCompletar(salida)).toEqual({ lint: "false", build: "false", docker: "false", solo_docs: "false", workflows: "true" });
    expect(salida.pruebas).toBe("true");
  });

  it("un workflow nuevo (docker-build-publish) tampoco dispara Docker", () => {
    const { salida } = escenario((d) => escribir(d, ".github/workflows/nuevo.yml", "name: N"));
    expect(salida.docker).toBe("false");
    expect(salida.workflows).toBe("true");
  });

  it("scripts de validación de CI no compilan ni construyen", () => {
    const { salida } = escenario((d) => escribir(d, "scripts/revisar-secretos.sh", "echo 2"));
    expect(salida).toMatchObject({ lint: "false", build: "false", docker: "false", workflows: "true" });
  });

  it("rebrand.mjs es código Node: lint y build", () => {
    const { salida } = escenario((d) => escribir(d, "scripts/rebrand.mjs", "// x"));
    expect(salida).toMatchObject({ lint: "true", build: "true", docker: "false", workflows: "false" });
  });

  it("documentación mezclada con Dockerfile: solo Docker", () => {
    const { salida } = escenario((d) => {
      escribir(d, "README.md", "# otro");
      escribir(d, "Dockerfile", "FROM node:22");
    });
    expect(sinCompletar(salida)).toEqual({ lint: "false", build: "false", docker: "true", solo_docs: "false", workflows: "false" });
  });

  it("borrar un archivo de código cuenta como cambio", () => {
    const { salida } = escenario((d) => rmSync(join(d, "src/a.ts")));
    expect(salida.lint).toBe("true");
    expect(salida.build).toBe("true");
  });

  it("renombrar código lista origen y destino (sin detección de renombres)", () => {
    const { salida } = escenario((d) => {
      git(d, "mv", "src/a.ts", "src/b.ts");
    });
    expect(salida.lint).toBe("true");
    expect(salida.build).toBe("true");
  });

  it("renombrar un insumo de imagen corre Docker", () => {
    const { salida } = escenario((d) => git(d, "mv", "scripts/migrate.mjs", "scripts/migrar.mjs"));
    expect(salida.docker).toBe("true");
  });
});

describe("clasificar-cambios: huella de insumos de Docker", () => {
  const fpDe = (dir: string, base: string) => clasificar(dir, ["--base", base]).salida.fingerprint;

  it.each([
    ["src/", (d: string) => escribir(d, "src/a.ts", "export const a = 9;")],
    ["un workflow", (d: string) => escribir(d, ".github/workflows/ci.yml", "name: otro")],
    ["documentación", (d: string) => escribir(d, "README.md", "# otro")],
    ["docs/openapi.json (no es insumo de Docker)", (d: string) => escribir(d, "docs/openapi.json", '{"n":1}')],
    ["pruebas", (d: string) => escribir(d, "tests/unit/a.test.ts", "otra")],
  ])("cambiar %s deja la huella igual", (_nombre, cambio) => {
    const { dir, base } = baseRepo();
    const h0 = fpDe(dir, base);
    expect(h0).toBeTruthy();
    cambio(dir);
    confirmar(dir, "cambio");
    expect(fpDe(dir, base)).toBe(h0);
  });

  it.each([
    ["package.json", (d: string) => escribir(d, "package.json", '{"dep":1}')],
    ["pnpm-lock.yaml", (d: string) => escribir(d, "pnpm-lock.yaml", "lock2")],
    ["SQL de drizzle", (d: string) => escribir(d, "drizzle/0001.sql", "select 2;")],
    ["Dockerfile", (d: string) => escribir(d, "Dockerfile", "FROM node:23")],
    ["borrar Dockerfile", (d: string) => rmSync(join(d, "Dockerfile"))],
  ])("cambiar %s cambia la huella", (_nombre, cambio) => {
    const { dir, base } = baseRepo();
    const h0 = fpDe(dir, base);
    cambio(dir);
    confirmar(dir, "insumo");
    expect(fpDe(dir, base)).not.toBe(h0);
  });

  it("cambiar solo el modo de un insumo (chmod +x) cambia la huella", () => {
    const { dir, base } = baseRepo();
    const h0 = fpDe(dir, base);
    chmodSync(join(dir, "Dockerfile"), 0o755);
    git(dir, "update-index", "--chmod=+x", "Dockerfile");
    confirmar(dir, "modo");
    expect(fpDe(dir, base)).not.toBe(h0);
  });

  it("PR acumulado: tras cambiar un insumo, los cambios de src/ posteriores no mueven la huella", () => {
    const { dir, base } = baseRepo();
    const hBase = fpDe(dir, base);
    escribir(dir, "package.json", '{"dep":2}');
    const h1 = confirmar(dir, "deps");
    const huellaTrasDeps = fpDe(dir, base);
    expect(huellaTrasDeps).toBeTruthy();
    expect(huellaTrasDeps).not.toBe(hBase);
    escribir(dir, "src/a.ts", "export const a = 7;");
    escribir(dir, ".github/workflows/ci.yml", "name: otro");
    confirmar(dir, "codigo y workflow");
    expect(fpDe(dir, base)).toBe(huellaTrasDeps);
    // Desde el commit de deps, el último push no corre Docker.
    expect(clasificar(dir, ["--base", h1]).salida.docker).toBe("false");
  });

  it("fuera de un repo git no hay huella", () => {
    const dir = mkdtempSync(join(tmpdir(), "ci-sin-git-"));
    sembrados.push(dir);
    const { salida, status } = clasificar(dir, ["--base", "HEAD"]);
    expect(status).toBe(0);
    expect(salida.completo).toBe("true");
    expect(salida.fingerprint).toBe("");
  });
});

describe("clasificar-cambios: saltable (la marca puede evitar el build)", () => {
  it("PR normal es saltable", () => {
    const { dir, base } = baseRepo();
    escribir(dir, "src/a.ts", "x");
    confirmar(dir, "pr");
    expect(clasificar(dir, ["--base", base]).salida.saltable).toBe("true");
  });

  it("push a una rama distinta de main es saltable", () => {
    const { dir, base } = baseRepo();
    escribir(dir, "src/a.ts", "x");
    confirmar(dir, "push");
    expect(clasificar(dir, ["--base", base], { GITHUB_EVENT_NAME: "push", RAMA: "feat/x" }).salida.saltable).toBe("true");
  });

  it("push a main NO es saltable (fuerza build)", () => {
    const { dir, base } = baseRepo();
    escribir(dir, "package.json", "{}\n");
    confirmar(dir, "push main");
    expect(clasificar(dir, ["--base", base], { GITHUB_EVENT_NAME: "push", RAMA: "main" }).salida.saltable).toBe("false");
  });

  it("workflow_dispatch no es saltable (manual)", () => {
    const { dir, base } = baseRepo();
    escribir(dir, "src/a.ts", "x");
    confirmar(dir, "manual");
    expect(clasificar(dir, ["--base", base], { GITHUB_EVENT_NAME: "workflow_dispatch" }).salida.saltable).toBe("false");
  });

  it("--completo y las dudas no son saltables", () => {
    const { dir } = baseRepo();
    expect(clasificar(dir, ["--completo"]).salida.saltable).toBe("false");
    expect(clasificar(dir, ["--base", "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef"]).salida.saltable).toBe("false");
  });
});

describe("clasificar-cambios: duda y errores corren todo", () => {
  it("diff vacío corre todo", () => {
    const { dir, base } = baseRepo();
    const { salida } = clasificar(dir, ["--base", base]);
    expect(sinCompletar(salida)).toEqual({ lint: "true", build: "true", docker: "true", solo_docs: "false", workflows: "true" });
    expect(salida.completo).toBe("true");
  });

  it("base inexistente corre todo", () => {
    const { dir } = baseRepo();
    const { salida, status } = clasificar(dir, ["--base", "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef"]);
    expect(status).toBe(0);
    expect(salida.completo).toBe("true");
    expect(salida.docker).toBe("true");
  });

  it("--completo fuerza todo", () => {
    const { dir } = baseRepo();
    const { salida } = clasificar(dir, ["--completo"]);
    expect(salida).toMatchObject({ completo: "true", lint: "true", build: "true", docker: "true", workflows: "true" });
  });

  it("argumento desconocido falla con código 2", () => {
    const { dir } = baseRepo();
    const { status, salida } = clasificar(dir, ["--inventado"]);
    expect(status).toBe(2);
    expect(salida.completo).toBeUndefined();
  });

  it("push con `before` de ceros (rama nueva) corre todo", () => {
    const { dir } = baseRepo();
    escribir(dir, "README.md", "x");
    confirmar(dir, "cambio");
    const { salida } = clasificar(dir, [], {
      GITHUB_EVENT_NAME: "push",
      ANTES_PUSH: CERO,
      RAMA: "rama",
      GITHUB_REPOSITORY: "nadie/nada",
    });
    expect(salida.completo).toBe("true");
  });

  it("push sin poder consultar la última corrida correcta corre todo", () => {
    const { dir, base } = baseRepo();
    escribir(dir, "README.md", "x");
    confirmar(dir, "cambio");
    const { salida } = clasificar(dir, [], {
      GITHUB_EVENT_NAME: "push",
      ANTES_PUSH: base,
      RAMA: "rama",
      GITHUB_REPOSITORY: "nadie-inexistente-xyz/nada",
      GH_TOKEN: "",
    });
    expect(salida.completo).toBe("true");
    expect(salida.docker).toBe("true");
  });

  it("workflow_dispatch corre todo", () => {
    const { dir } = baseRepo();
    const { salida } = clasificar(dir, [], { GITHUB_EVENT_NAME: "workflow_dispatch" });
    expect(salida.completo).toBe("true");
  });
});

describe("clasificar-cambios: modo pull_request", () => {
  it("compara el merge con HEAD^1: solo cambios del PR", () => {
    const { dir } = baseRepo();
    escribir(dir, "src/a.ts", "export const a = 5;");
    confirmar(dir, "pr");
    const { salida } = clasificar(dir, [], { GITHUB_EVENT_NAME: "pull_request" });
    expect(salida.completo).toBe("false");
    expect(sinCompletar(salida)).toEqual({ lint: "true", build: "true", docker: "false", solo_docs: "false", workflows: "false" });
  });
});
