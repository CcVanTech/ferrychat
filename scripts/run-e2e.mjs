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
 *   pnpm e2e a b c --aislado --paralelo=3   # app y base propias por trabajador
 *   pnpm e2e corto --ver --paralelo=1       # Chromium con ventana y más despacio
 *
 * Los e2e crean datos de prueba en la base a la que apunte `.env`, por eso
 * `--all` pide confirmación (o `--yes`). Con `--paralelo=N` (>1) la salida de
 * cada guion va a su propio log y al final se imprime una tabla con duración.
 * Los guiones que comparten ajustes globales (ver `GRUPOS_EXCLUSIVOS` en
 * `scripts/lib/e2e-run.mjs`) no corren juntos aunque sobre paralelismo; con
 * `--aislado` cada trabajador tiene su app y su base y los turnos desaparecen.
 * Antes de lanzar nada comprueba que el entorno traiga las variables que piden
 * los guiones elegidos (`.env.e2e.example` es la configuración lista) y sale
 * con la lista de las que faltan.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  closeSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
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
  gruposEfectivos,
  repartirGuiones,
  rutaFallidos,
  seleccionarGuiones,
  trabajadoresPara,
  variablesFaltantes,
} from "./lib/e2e-run.mjs";
import { crearGestorAislado } from "./lib/e2e-aislado.mjs";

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
    env: { ...env, E2E_GUION_NOMBRE: nombre },
  });
  if (r.error) {
    console.error(`No se pudo ejecutar ${archivo}: ${r.error.message}`);
    return 1;
  }
  return r.status ?? 1;
}

function buscarCaptura(dir, nombre) {
  if (!dir) return undefined;
  try {
    const archivos = readdirSync(dir)
      .filter((f) => f === `${nombre}.png` || (f.startsWith(`${nombre}-`) && f.endsWith(".png")))
      .sort();
    return archivos.length ? path.join(dir, archivos[0]) : undefined;
  } catch {
    return undefined;
  }
}

function correrEnLog(nombre, args, env, dirLogs, gestor = null) {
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
      const captura = codigo === 0 ? undefined : buscarCaptura(env.E2E_CAPTURA_FALLO_DIR, nombre);
      resolve({ nombre, codigo, ms: Date.now() - inicio, log, ...(captura ? { captura } : {}) });
    };
    let hijo;
    try {
      hijo = spawn(process.execPath, [...flags, archivo, ...args], {
        cwd: raiz,
        env: { ...env, E2E_GUION_NOMBRE: nombre },
        stdio: ["ignore", fd, fd],
        detached: Boolean(gestor),
      });
      if (gestor) gestor.rastrear(hijo);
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

async function correrParalelo(lista, args, env, paralelo, dirLogs, aislado = false) {
  const pendientes = [...lista];
  const enCurso = new Map();
  const resultados = [];
  const inicio = Date.now();
  const grupos = gruposEfectivos(aislado);
  const lanzar = (nombre) => {
    const promesa = correrEnLog(nombre, args, env, dirLogs).then((r) => {
      enCurso.delete(nombre);
      return r;
    });
    enCurso.set(nombre, promesa);
  };
  while (pendientes.length || enCurso.size) {
    while (pendientes.length && enCurso.size < paralelo) {
      const siguiente = elegirSiguiente(pendientes, enCurso.keys(), grupos);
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

async function correrCubo(nombres, indice, gestor, args, dirLogs, dirCapturas) {
  const resultados = [];
  for (const nombre of nombres) {
    const envGuion = gestor.envDeTrabajador(indice, {
      E2E_CAPTURA_FALLO_DIR: dirCapturas,
      E2E_GUION_NOMBRE: nombre,
    });
    const r = await correrEnLog(nombre, args, envGuion, dirLogs, gestor);
    resultados.push(r);
    console.log(`${r.codigo === 0 ? "✓" : "✗"} ${r.nombre}  ${formatearDuracion(r.ms)}`);
  }
  return resultados;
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
  "Uso: pnpm e2e <nombre> [args…] | <nombre> <nombre>… [--paralelo=N] [--aislado] [--ver] | --fallidos | --list | --all [--yes] [--excluir=a,b] [--sin-ui]";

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

const { todos, fallidos, yes, sinUi, paralelo, aislado, ver } = analisis;
// `baseUrlDelEntorno` carga `.env` en process.env: se llama ANTES de copiar el
// entorno para que `--aislado` vea DATABASE_URL y E2E_EMAIL/PASSWORD.
const baseActual = baseUrlDelEntorno();
const env = { ...process.env };
if (sinUi) env.E2E_SIN_UI = "1";
if (ver) env.E2E_VER = "1";
const args = analisis.args;
const dirCapturas = mkdtempSync(path.join(os.tmpdir(), "ferrychat-e2e-fallos-"));
env.E2E_CAPTURA_FALLO_DIR = dirCapturas;

let lista = [];
if (todos) {
  lista = seleccionarGuiones({ todos: true, disponibles, alias: ALIAS, excluir: analisis.excluir });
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

const faltan = variablesFaltantes(lista, env);
if (faltan.length) {
  const cuales = lista.length === 1 ? `el guion ${lista[0]}` : `los guiones ${lista.join(", ")}`;
  console.error(
    `Faltan variables de entorno para ${cuales}:\n` +
      faltan.map((v) => `  - ${v}`).join("\n") +
      "\nCopia .env.e2e.example a .env.e2e y cárgalo con " +
      "`node --env-file=.env.e2e scripts/run-e2e.mjs <guion>`, o completa `.env`. No se ejecutó nada."
  );
  process.exit(2);
}

if (todos && !yes) {
  if (!process.stdin.isTTY) {
    console.error(
      "--all crea datos de prueba en la base de .env y necesita confirmación: " +
        "sin terminal interactiva, pasa --yes explícitamente. No se ejecutó nada."
    );
    process.exit(2);
  }
  const r = await preguntar(`¿Correr ${lista.length} e2e contra ${baseActual}? [s/N] `);
  if (!/^(s|si|sí|y|yes)$/i.test(r)) {
    console.log("Cancelado.");
    process.exit(1);
  }
}

// Un solo guion en serie: comportamiento idéntico al de siempre (salida en vivo
// y código del hijo), pero anotando si falló para `--fallidos`.
if (!todos && !fallidos && lista.length === 1 && paralelo === 1 && !aislado) {
  const nombre = lista[0];
  const codigo = correr(nombre, args, env);
  if (codigo !== 0) {
    const captura = buscarCaptura(dirCapturas, nombre);
    if (captura) console.error(`Captura del fallo: ${captura}`);
  }
  guardarFallidos(codigo === 0 ? [] : [nombre], baseActual);
  process.exit(codigo);
}

let gestorAislado = null;
let limpiando = null;
const limpiarTodo = () => {
  if (limpiando) return limpiando;
  limpiando = (async () => {
    if (gestorAislado) await gestorAislado.limpiar();
  })();
  return limpiando;
};
for (const senal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(senal, async () => {
    console.error(`\n(${senal}) limpiando trabajadores, bases y directorios…`);
    try {
      await limpiarTodo();
    } finally {
      process.exit(130);
    }
  });
}

let resultados;
let totalMs;
if (aislado) {
  const dirLogs = mkdtempSync(path.join(os.tmpdir(), "ferrychat-e2e-logs-"));
  const trabajadores = trabajadoresPara(lista, paralelo, true);
  console.log(
    `Ejecutando ${lista.length} guion(es) con --aislado · ${trabajadores} trabajador(es) · logs en ${dirLogs}`
  );
  if (ver) console.log("--ver: Chromium con ventana y más despacio (--paralelo=1).");
  let errorAislado = null;
  try {
    gestorAislado = crearGestorAislado({ raiz, envBase: env, cantidad: trabajadores, dirLogs });
    const inicio = Date.now();
    await gestorAislado.iniciar();
    console.log(
      `Bases aisladas listas (${gestorAislado.bases.join(", ")}); se borran al terminar.`
    );
    const cubos = repartirGuiones(lista, trabajadores);
    const porCubo = await Promise.all(
      cubos.map((cubo, i) => correrCubo(cubo, i + 1, gestorAislado, args, dirLogs, dirCapturas))
    );
    totalMs = Date.now() - inicio;
    const porNombre = new Map(porCubo.flat().map((r) => [r.nombre, r]));
    resultados = lista.map((n) => porNombre.get(n)).filter(Boolean);
  } catch (error) {
    errorAislado = error;
  } finally {
    await limpiarTodo();
    gestorAislado = null;
  }
  if (errorAislado) {
    console.error(`\n✗ --aislado se detuvo: ${errorAislado?.message ?? errorAislado}`);
    process.exit(1);
  }
} else if (paralelo > 1) {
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
if (!fallidosAhora.length) {
  try {
    rmSync(dirCapturas, { recursive: true, force: true });
  } catch {
    // queda en temporal; nada en el repositorio
  }
}
process.exit(fallidosAhora.length ? 1 : 0);
