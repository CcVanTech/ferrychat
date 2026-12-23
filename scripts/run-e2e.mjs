#!/usr/bin/env node
/**
 * Ejecutor genérico de los guiones E2E (`scripts/e2e-<nombre>.mjs`).
 *
 *   pnpm e2e <nombre> [args…]        # corre un e2e (con `node --env-file=.env`)
 *   pnpm e2e a b c [--paralelo=N]    # varios a la vez (N por defecto: 1)
 *   pnpm e2e --fallidos              # relanza solo los que fallaron la última vez
 *   pnpm e2e --list                  # nombres disponibles y alias
 *   pnpm e2e --all [--yes] [--excluir=a,b]   # todos, sin parar al primer fallo
 *   pnpm e2e pedidos --sin-ui        # = E2E_SIN_UI=1 en el entorno del hijo
 *
 * Los e2e crean datos de prueba en la base a la que apunte `.env`, por eso
 * `--all` pide confirmación (o `--yes`). Con `--paralelo=N` (>1) la salida de
 * cada guion va a su propio log y al final se imprime una tabla con duración.
 * Los guiones que comparten ajustes globales (ver `GRUPOS_EXCLUSIVOS` en
 * `scripts/lib/e2e-run.mjs`) no corren juntos aunque sobre paralelismo.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  closeSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";
import {
  ALIAS_DEFECTO,
  GRUPOS_EXCLUSIVOS,
  analizarArgumentos,
  elegirSiguiente,
  formatearDuracion,
  formatearTabla,
  rutaFallidos,
  seleccionarGuiones,
} from "./lib/e2e-run.mjs";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, "..");

/** Nombres cortos históricos → nombre real del archivo (sin `e2e-` ni `.mjs`). */
const ALIAS = ALIAS_DEFECTO;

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

function correrEnLog(nombre, args, env, dirLogs) {
  return new Promise((resolve) => {
    const archivo = path.join("scripts", `e2e-${nombre}.mjs`);
    const flags = existsSync(path.join(raiz, ".env")) ? ["--env-file=.env"] : [];
    const log = path.join(dirLogs, `${nombre}.log`);
    const fd = openSync(log, "w", 0o600);
    const inicio = Date.now();
    let terminado = false;
    const cerrar = (codigo) => {
      if (terminado) return;
      terminado = true;
      try {
        closeSync(fd);
      } catch {
        // ya cerrado
      }
      resolve({ nombre, codigo, ms: Date.now() - inicio, log });
    };
    let hijo;
    try {
      hijo = spawn(process.execPath, [...flags, archivo, ...args], {
        cwd: raiz,
        env,
        stdio: ["ignore", fd, fd],
      });
    } catch (error) {
      try {
        writeSync(fd, `No se pudo ejecutar ${archivo}: ${error.message}\n`);
      } catch {
        // sin log disponible
      }
      console.error(`No se pudo ejecutar ${archivo}: ${error.message}`);
      cerrar(1);
      return;
    }
    hijo.on("error", (error) => {
      try {
        writeSync(fd, `No se pudo ejecutar ${archivo}: ${error.message}\n`);
      } catch {
        // sin log disponible
      }
      console.error(`No se pudo ejecutar ${archivo}: ${error.message}`);
      cerrar(1);
    });
    hijo.on("close", (codigo) => cerrar(codigo ?? 1));
  });
}

function correrSerie(lista, args, env) {
  const resultados = [];
  const inicio = Date.now();
  for (const nombre of lista) {
    console.log(`\n=== e2e ${nombre} ===`);
    const t0 = Date.now();
    const codigo = correr(nombre, args, env);
    resultados.push({ nombre, codigo, ms: Date.now() - t0 });
  }
  return { resultados, totalMs: Date.now() - inicio };
}

async function correrParalelo(lista, args, env, paralelo, dirLogs) {
  const pendientes = [...lista];
  const enCurso = new Map();
  const resultados = [];
  const inicio = Date.now();
  const lanzar = (nombre) => {
    const promesa = correrEnLog(nombre, args, env, dirLogs).then((r) => {
      enCurso.delete(nombre);
      return r;
    });
    enCurso.set(nombre, promesa);
  };
  while (pendientes.length || enCurso.size) {
    while (pendientes.length && enCurso.size < paralelo) {
      const siguiente = elegirSiguiente(pendientes, enCurso.keys());
      if (!siguiente) break;
      pendientes.splice(pendientes.indexOf(siguiente), 1);
      lanzar(siguiente);
    }
    if (!enCurso.size) break;
    const terminado = await Promise.race(enCurso.values());
    resultados.push(terminado);
    console.log(`${terminado.codigo === 0 ? "✓" : "✗"} ${terminado.nombre}  ${formatearDuracion(terminado.ms)}`);
  }
  const porNombre = new Map(resultados.map((r) => [r.nombre, r]));
  return {
    resultados: lista.map((n) => porNombre.get(n)).filter(Boolean),
    totalMs: Date.now() - inicio,
  };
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

const archivoFallidos = rutaFallidos(raiz);

function leerFallidos(baseActual) {
  try {
    const datos = JSON.parse(readFileSync(archivoFallidos, "utf8"));
    if (datos?.base && datos.base !== baseActual) return [];
    return Array.isArray(datos?.fallidos) ? datos.fallidos.filter((n) => typeof n === "string") : [];
  } catch {
    return [];
  }
}

function guardarFallidos(fallidos, baseActual) {
  try {
    writeFileSync(
      archivoFallidos,
      JSON.stringify({ base: baseActual, fallidos, actualizadoEn: new Date().toISOString() }),
      { mode: 0o600, encoding: "utf8" }
    );
  } catch (error) {
    console.error(`(aviso) no se pudo guardar la lista de guiones fallidos: ${error.message}`);
  }
}

const Uso =
  "Uso: pnpm e2e <nombre> [args…] | <nombre> <nombre>… [--paralelo=N] | --fallidos | --list | --all [--yes] [--excluir=a,b] [--sin-ui]";

const argv = process.argv.slice(2);
const analisis = analizarArgumentos(argv, { alias: ALIAS, disponibles });

if (argv.length === 0 || analisis.ayuda) {
  console.log(Uso);
  process.exit(argv.length === 0 ? 2 : 0);
}

if (analisis.listar) {
  console.log(`E2E disponibles (${disponibles.length}):`);
  for (const n of disponibles) console.log(`  ${n}`);
  console.log("\nAlias:");
  for (const [corto, real] of Object.entries(ALIAS)) console.log(`  ${corto} → ${real}`);
  console.log("\nGrupos exclusivos (no corren a la vez entre sí):");
  for (const [grupo, miembros] of Object.entries(GRUPOS_EXCLUSIVOS)) {
    console.log(`  ${grupo}: ${miembros.join(", ")}`);
  }
  process.exit(0);
}

if (analisis.errores.length) {
  for (const error of analisis.errores) console.error(error);
  console.error(Uso);
  process.exit(2);
}

if (analisis.desconocido) {
  const nombre = analisis.desconocido;
  console.error(`E2E desconocido: «${nombre}». ¿Quisiste decir: ${sugerencias(nombre).join(", ")}?`);
  console.error("Usa `pnpm e2e --list` para ver todos.");
  process.exit(2);
}

const { todos, fallidos, yes, sinUi, paralelo } = analisis;
const env = { ...process.env };
if (sinUi) env.E2E_SIN_UI = "1";
const args = analisis.args;
const baseActual = baseUrlDelEntorno();

let lista = [];
if (todos) {
  const baseUrl = baseActual;
  lista = seleccionarGuiones({ todos: true, disponibles, alias: ALIAS, excluir: analisis.excluir });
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
} else if (fallidos) {
  const ultimos = leerFallidos(baseActual);
  if (!ultimos.length) {
    console.error(
      "No hay guiones fallidos de la última corrida contra esta base. Corre primero algún e2e."
    );
    process.exit(1);
  }
  lista = seleccionarGuiones({
    fallidos: true,
    fallidosUltimos: ultimos,
    disponibles,
    alias: ALIAS,
    excluir: analisis.excluir,
  });
  if (!lista.length) {
    console.error("Los guiones fallidos de la última corrida ya no están disponibles o quedaron excluidos.");
    process.exit(1);
  }
  console.log(`Reintentando fallidos: ${lista.join(", ")}`);
} else {
  if (!analisis.nombres.length) {
    console.error("Falta el nombre del e2e. Usa `pnpm e2e --list`.");
    process.exit(2);
  }
  lista = seleccionarGuiones({
    nombres: analisis.nombres,
    disponibles,
    alias: ALIAS,
    excluir: analisis.excluir,
  });
}

if (!lista.length) {
  console.error("No quedó ningún guion por correr.");
  process.exit(2);
}

// Un solo guion en serie: comportamiento idéntico al de siempre (salida en vivo
// y código del hijo), pero anotando si falló para `--fallidos`.
if (!todos && !fallidos && lista.length === 1 && paralelo === 1) {
  const nombre = lista[0];
  const codigo = correr(nombre, args, env);
  guardarFallidos(codigo === 0 ? [] : [nombre], baseActual);
  process.exit(codigo);
}

let resultados;
let totalMs;
if (paralelo > 1) {
  const dirLogs = mkdtempSync(path.join(os.tmpdir(), "ferrychat-e2e-logs-"));
  console.log(`Ejecutando ${lista.length} guion(es) con --paralelo=${paralelo} · logs en ${dirLogs}`);
  if (lista.length > 1) {
    console.log("Los guiones de un mismo grupo exclusivo se turnan; ver `pnpm e2e --list`.");
  }
  ({ resultados, totalMs } = await correrParalelo(lista, args, env, paralelo, dirLogs));
} else {
  ({ resultados, totalMs } = correrSerie(lista, args, env));
}

console.log(formatearTabla(resultados, { totalMs }));
const fallidosAhora = resultados.filter((r) => r.codigo !== 0).map((r) => r.nombre);
guardarFallidos(fallidosAhora, baseActual);
process.exit(fallidosAhora.length ? 1 : 0);
