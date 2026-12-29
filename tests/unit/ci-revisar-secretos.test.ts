import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, copyFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// scripts/revisar-secretos.sh en repos git temporales: positivos, negativos y
// errores de git. El valor sospechoso se arma en tiempo de ejecución para que
// este archivo no contenga una llave que el propio escaneo marque.
const SCRIPT = resolve(__dirname, "../../scripts/revisar-secretos.sh");
const sembrados: string[] = [];
const LLAVE_FALSA = "sk-or-v1-" + "a".repeat(40);

afterAll(() => {
  for (const d of sembrados) rmSync(d, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): void {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
}

function repoConScript(): string {
  const dir = mkdtempSync(join(tmpdir(), "ci-secretos-"));
  sembrados.push(dir);
  git(dir, "init", "-q");
  mkdirSync(join(dir, "scripts"), { recursive: true });
  copyFileSync(SCRIPT, join(dir, "scripts/revisar-secretos.sh"));
  writeFileSync(join(dir, "README.md"), "# limpio\n");
  git(dir, "add", "-A");
  return dir;
}

function revisar(dir: string) {
  const r = spawnSync("bash", ["scripts/revisar-secretos.sh"], { cwd: dir, encoding: "utf8" });
  return { status: r.status, salida: `${r.stdout}${r.stderr}` };
}

describe("revisar-secretos: positivos y negativos", () => {
  it("repo limpio: sale 0 y dice que no hay hallazgos", () => {
    const { status, salida } = revisar(repoConScript());
    expect(status).toBe(0);
    expect(salida).toContain("Sin secretos a la vista.");
  });

  it("una llave en un archivo versionado: sale 1, nombra archivo y línea, no el valor", () => {
    const dir = repoConScript();
    writeFileSync(join(dir, "src.ts"), `const k = "${LLAVE_FALSA}";\n`);
    git(dir, "add", "-A");
    const { status, salida } = revisar(dir);
    expect(status).toBe(1);
    expect(salida).toContain("src.ts:1");
    expect(salida).not.toContain(LLAVE_FALSA);
    expect(salida).not.toContain("Sin secretos a la vista.");
  });

  it(".env versionado: sale 1", () => {
    const dir = repoConScript();
    writeFileSync(join(dir, ".env"), "X=1\n");
    git(dir, "add", "-A");
    const { status, salida } = revisar(dir);
    expect(status).toBe(1);
    expect(salida).toContain(".env");
  });

  it(".env.example sí se permite", () => {
    const dir = repoConScript();
    writeFileSync(join(dir, ".env.example"), "X=REEMPLAZA_ESTO\n");
    git(dir, "add", "-A");
    expect(revisar(dir).status).toBe(0);
  });

  it("una llave sin confirmar (fuera del índice) no cuenta: se revisa el árbol versionado", () => {
    const dir = repoConScript();
    writeFileSync(join(dir, "nuevo.ts"), `const k = "${LLAVE_FALSA}";\n`);
    const { status } = revisar(dir);
    expect(status).toBe(0);
  });
});

describe("revisar-secretos: errores de git no pasan en verde", () => {
  it("fuera de un repo git sale 2, no 0", () => {
    const dir = mkdtempSync(join(tmpdir(), "ci-secretos-sin-git-"));
    sembrados.push(dir);
    mkdirSync(join(dir, "scripts"), { recursive: true });
    copyFileSync(SCRIPT, join(dir, "scripts/revisar-secretos.sh"));
    const { status, salida } = revisar(dir);
    expect(status).toBe(2);
    expect(salida).not.toContain("Sin secretos a la vista.");
  });

  it("índice corrupto (git ls-files falla) sale 2", () => {
    const dir = repoConScript();
    writeFileSync(join(dir, ".git", "index"), "basura");
    const { status, salida } = revisar(dir);
    expect(status).toBe(2);
    expect(salida).not.toContain("Sin secretos a la vista.");
  });
});
