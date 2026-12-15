#!/usr/bin/env node
/**
 * Ejecutor genérico de los guiones E2E (`scripts/e2e-<nombre>.mjs`).
 *
 *   pnpm e2e <nombre> [args…]        # corre un e2e (con `node --env-file=.env`)
 *   pnpm e2e --list                  # nombres disponibles y alias
 *   pnpm e2e --all [--yes] [--excluir=a,b]   # todos en serie, sin parar al primer fallo
 *   pnpm e2e pedidos --sin-ui        # = E2E_SIN_UI=1 en el entorno del hijo
 *
 * Los e2e crean datos de prueba en la base a la que apunte `.env`, por eso
 * `--all` pide confirmación (o `--yes`). No cambia el contrato de los .mjs:
 * solo pasa argumentos y entorno tal cual y sale con el código del hijo.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, "..");

/** Nombres cortos históricos → nombre real del archivo (sin `e2e-` ni `.mjs`). */
const ALIAS = {
  lista: "lista-compartida",
  fijar: "fijar-chats",
  "no-se-pierda": "que-no-se-pierda-nada",
};

const disponibles = readdirSync(aqui)
  .filter((f) => /^e2e-.+\.mjs$/.test(f))
  .map((f) => f.slice(4, -4))
  .sort();

function distancia(a, b) {
  const fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previo = fila[0];
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = fila[j];
      fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = tmp;
    }
  }
  return fila[b.length];
}

function sugerencias(nombre) {
  const candidatos = [...disponibles, ...Object.keys(ALIAS)];
  return candidatos
    .map((c) => ({ c, d: c.includes(nombre) || nombre.includes(c) ? 0 : distancia(nombre, c) }))
    .sort((x, y) => x.d - y.d)
    .slice(0, 3)
    .map((x) => x.c);
}

function resolver(nombre) {
  const real = ALIAS[nombre] ?? nombre;
  return disponibles.includes(real) ? real : null;
}

function correr(nombre, args, env) {
  const archivo = path.join("scripts", `e2e-${nombre}.mjs`);
  const flags = existsSync(path.join(raiz, ".env")) ? ["--env-file=.env"] : [];
  const r = spawnSync(process.execPath, [...flags, archivo, ...args], {
    cwd: raiz,
    stdio: "inherit",
    env,
  });
  if (r.error) {
    console.error(`No se pudo ejecutar ${archivo}: ${r.error.message}`);
    return 1;
  }
  return r.status ?? 1;
}

function preguntar(texto) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(texto, (r) => {
      rl.close();
      resolve(r.trim());
    })
  );
}

function baseUrlDelEntorno() {
  try {
    if (existsSync(path.join(raiz, ".env"))) process.loadEnvFile(path.join(raiz, ".env"));
  } catch {
    // sin .env legible: se muestra lo que haya en el entorno
  }
  return process.env.BASE_URL || process.env.APP_BASE_URL || "(sin BASE_URL ni APP_BASE_URL)";
}

const argv = process.argv.slice(2);

if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
  console.log(
    "Uso: pnpm e2e <nombre> [args…] | --list | --all [--yes] [--excluir=a,b] [--sin-ui]"
  );
  process.exit(argv.length === 0 ? 2 : 0);
}

if (argv.includes("--list")) {
  console.log(`E2E disponibles (${disponibles.length}):`);
  for (const n of disponibles) console.log(`  ${n}`);
  console.log("\nAlias:");
  for (const [corto, real] of Object.entries(ALIAS)) console.log(`  ${corto} → ${real}`);
  process.exit(0);
}

// Flags propios del ejecutor; el resto viaja al hijo sin tocar.
let todos = false;
let yes = false;
let sinUi = false;
let excluir = [];
const resto = [];
for (const a of argv) {
  if (a === "--all") todos = true;
  else if (a === "--yes") yes = true;
  else if (a === "--sin-ui") sinUi = true;
  else if (a.startsWith("--excluir=")) excluir = a.slice(10).split(",").map((s) => s.trim()).filter(Boolean);
  else resto.push(a);
}

const env = { ...process.env };
if (sinUi) env.E2E_SIN_UI = "1";

if (todos) {
  const fuera = new Set(excluir.map((e) => resolver(e) ?? e));
  const lista = disponibles.filter((n) => !fuera.has(n));
  const baseUrl = baseUrlDelEntorno();
  if (!yes) {
    if (!process.stdin.isTTY) {
      console.error(
        "--all crea datos de prueba en la base de .env y necesita confirmación: " +
          "sin terminal interactiva, pasa --yes explícitamente. No se ejecutó nada."
      );
      process.exit(2);
    }
    const r = await preguntar(`¿Correr ${lista.length} e2e contra ${baseUrl}? [s/N] `);
    if (!/^(s|si|sí|y|yes)$/i.test(r)) {
      console.log("Cancelado.");
      process.exit(1);
    }
  }
  const envHijos = { ...process.env, ...env };
  const resultados = [];
  for (const nombre of lista) {
    console.log(`\n=== e2e ${nombre} ===`);
    resultados.push({ nombre, codigo: correr(nombre, resto, envHijos) });
  }
  console.log("\n=== Resumen ===");
  for (const { nombre, codigo } of resultados) console.log(`${codigo === 0 ? "✓" : "✗"} ${nombre}`);
  const fallidos = resultados.filter((r) => r.codigo !== 0).length;
  console.log(`\n${resultados.length - fallidos}/${resultados.length} en verde`);
  process.exit(fallidos ? 1 : 0);
}

const [nombre, ...args] = resto;
if (!nombre) {
  console.error("Falta el nombre del e2e. Usa `pnpm e2e --list`.");
  process.exit(2);
}
const real = resolver(nombre);
if (!real) {
  console.error(`E2E desconocido: «${nombre}». ¿Quisiste decir: ${sugerencias(nombre).join(", ")}?`);
  console.error("Usa `pnpm e2e --list` para ver todos.");
  process.exit(2);
}
process.exit(correr(real, args, env));
