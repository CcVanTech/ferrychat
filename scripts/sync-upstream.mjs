#!/usr/bin/env node
/**
 * Sincroniza el fork FerryChat con el upstream (Vocero CRM).
 *
 * Modelo (docs/rebrand-ferrychat.md):
 *
 *   main          el producto FerryChat, donde se trabaja.
 *   sync/upstream la rama de sincronización: recibe `upstream/main`, se le
 *                 reaplica el rebrand y desde ahí se mergea a `main`.
 *
 * Se hace así porque el rebrand ensucia el histórico: si se mergeara
 * `upstream/main` directo en `main`, cada archivo rebautizado chocaría una y
 * otra vez. La rama deja ese ruido en un solo sitio y `main` avanza limpio.
 *
 * Uso:
 *
 *   node scripts/sync-upstream.mjs              # fetch + merge + rebrand + commit
 *   node scripts/sync-upstream.mjs --dry-run    # solo imprime el plan
 *   node scripts/sync-upstream.mjs --no-fetch   # usa lo que ya hay en local
 *
 * Nunca hace push ni force. Publicar `sync/upstream` y mover `main` es una
 * decisión de quien revisa el resultado.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAMA = "sync/upstream";
const REMOTO = "upstream";
const RAMA_REMOTA = `${REMOTO}/main`;
const MENSAJE = "chore(rebrand): aplicar FerryChat tras sync con upstream";

// Las herramientas del rebrand viven en la rama del producto, no en el
// upstream. Al cambiar a una `sync/upstream` recién creada desaparecen del
// disco, así que se guardan en memoria y se reponen si faltan: sin esto el
// primer sync no tendría con qué rebautizar (ni con qué reintentarse).
const HERRAMIENTAS = [
  "scripts/rebrand.mjs",
  "scripts/sync-upstream.mjs",
  "docs/rebrand-ferrychat.md",
];

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const NO_FETCH = args.includes("--no-fetch");

// --- Salida ----------------------------------------------------------------

const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const pintar = (codigo) => (texto) => (COLOR ? `\u001b[${codigo}m${texto}\u001b[0m` : texto);
const azul = pintar("36");
const ambar = pintar("33");
const rojo = pintar("31");
const verde = pintar("32");
const tenue = pintar("2");

function paso(texto) {
  console.log(`\n${azul("▸")} ${texto}`);
}

function aviso(texto) {
  console.log(`${ambar("!")} ${texto}`);
}

function morir(texto) {
  console.error(`\n${rojo("✗")} ${texto}`);
  process.exit(1);
}

// --- git -------------------------------------------------------------------

function git(argv, { heredar = false } = {}) {
  const r = spawnSync("git", argv, {
    stdio: heredar ? "inherit" : "pipe",
    encoding: "utf8",
    env: {
      ...process.env,
      // `--no-edit` ya cubre el mensaje del merge; esto es el cinturón: un
      // merge nunca debe quedarse esperando a un editor que nadie abrió.
      GIT_MERGE_AUTOEDIT: "no",
      GIT_EDITOR: "true",
      // Si el remoto pide credenciales, falla en vez de colgarse.
      GIT_TERMINAL_PROMPT: "0",
    },
  });
  if (r.error) morir(`No se pudo ejecutar git: ${r.error.message}`);
  return r;
}

function gitTexto(argv) {
  const r = git(argv);
  if (r.status !== 0) {
    morir(`\`git ${argv.join(" ")}\` falló:\n${(r.stderr || "").trim()}`);
  }
  return (r.stdout || "").trim();
}

function gitOk(argv) {
  return git(argv).status === 0;
}

// --- Contexto --------------------------------------------------------------

// Todo se hace desde la raíz del repo, venga de donde venga la invocación.
const raiz = git(["rev-parse", "--show-toplevel"]);
if (raiz.status !== 0) morir("Esto no parece un repositorio git (o git no está disponible).");
process.chdir(raiz.stdout.trim());

const ramaActual = gitTexto(["branch", "--show-current"]) || "(HEAD desprendido)";
const sucio = gitTexto(["status", "--porcelain"]);
const existeRama = gitOk(["show-ref", "--verify", "--quiet", `refs/heads/${RAMA}`]);
const existeRemota = gitOk(["rev-parse", "--verify", "--quiet", RAMA_REMOTA]);

// Copia en memoria de las herramientas, tomada de la rama desde la que se
// lanza el sync (la del producto). Se repone lo que falte tras el cambio.
const instantaneas = new Map();
for (const rel of HERRAMIENTAS) {
  const abs = join(process.cwd(), rel);
  if (existsSync(abs)) instantaneas.set(rel, readFileSync(abs, "utf8"));
}

const PLAN = [
  NO_FETCH ? `git fetch ${REMOTO}            (se omite: --no-fetch)` : `git fetch ${REMOTO}`,
  existeRama ? `reutilizar la rama local ${RAMA}` : `git branch --no-track ${RAMA} ${RAMA_REMOTA}`,
  `git switch ${RAMA}`,
  `git merge --no-edit ${RAMA_REMOTA}   (si hay conflicto: se detiene)`,
  "reponer scripts/rebrand.mjs y compañía si la rama no las trae",
  "node scripts/rebrand.mjs",
  `git add -A + commit "${MENSAJE}"  (solo si algo cambió)`,
  "node scripts/rebrand.mjs --check",
];

// --- Modo ensayo -----------------------------------------------------------

if (DRY) {
  console.log(`${azul("Plan de sync/upstream")} ${tenue("(ensayo: no se ejecuta nada)")}\n`);
  PLAN.forEach((p, i) => console.log(`  ${String(i + 1).padStart(2)}. ${p}`));
  console.log(
    `\n${tenue(`Rama actual: ${ramaActual} · árbol: ${sucio ? "con cambios sin confirmar" : "limpio"}`)}`,
  );
  if (!existeRemota) {
    aviso(`No existe ${RAMA_REMOTA} en local todavía; un sync real lo traería con git fetch.`);
  }
  if (sucio) {
    aviso("Con el árbol así, un sync real abortaría antes de empezar.");
  }
  console.log(
    `\n${tenue("Al terminar no publica nada: solo deja el resultado en la rama local.")}`,
  );
  process.exit(0);
}

// --- Árbol limpio ----------------------------------------------------------

if (sucio) {
  const muestra = sucio.split("\n").slice(0, 12).join("\n");
  const mas = sucio.split("\n").length > 12 ? "\n…" : "";
  morir(
    [
      "El árbol de trabajo no está limpio; un sync así mezclaría tus cambios con los del upstream.",
      "",
      muestra + mas,
      "",
      "Confirma o guarda lo pendiente y vuelve a intentarlo:",
      '  git add -A && git commit -m "…"',
      '  # o bien: git stash push -u -m "antes de sync:upstream"',
    ].join("\n"),
  );
}

// --- Traer el upstream -----------------------------------------------------

if (NO_FETCH) {
  aviso(`--no-fetch: se usa ${RAMA_REMOTA} tal como está en local.`);
} else {
  paso(`git fetch ${REMOTO}`);
  const r = git(["fetch", REMOTO], { heredar: true });
  if (r.status !== 0) {
    morir(`No se pudo actualizar \`${REMOTO}\`. Revisa la conexión y que el remoto exista.`);
  }
}

if (!gitOk(["rev-parse", "--verify", "--quiet", RAMA_REMOTA])) {
  morir(
    `No existe ${RAMA_REMOTA}. Configura el remoto y vuelve a intentarlo:\n  git remote add ${REMOTO} https://github.com/kevinrivm/vocero-crm.git\n  git fetch ${REMOTO}`,
  );
}

// --- Herramientas del rebrand ----------------------------------------------
//
// `sync/upstream` nace del upstream, que no conoce el fork: ni `rebrand.mjs`
// ni este script ni la guía están en su árbol. Sin ellos el primer sync no
// podría rebautizar (ni reintentarse tras un conflicto). Se reponen desde la
// rama actual, que sí los trae.

const refDestino = existeRama ? RAMA : RAMA_REMOTA;
const faltantes = HERRAMIENTAS.filter(
  (rel) => !gitOk(["cat-file", "-e", `${refDestino}:${rel}`]),
);
const sinRespaldo = faltantes.filter((rel) => !instantaneas.has(rel));

if (sinRespaldo.length > 0) {
  morir(
    [
      `${refDestino} no trae ${sinRespaldo.join(", ")} y esta rama tampoco:`,
      "no habría con qué rebautizar ni con qué reintentar el sync.",
      "",
      "Lanza el sync desde la rama del producto (la que ya tiene las",
      "herramientas) o tráelas a mano:",
      `  git checkout <rama-del-producto> -- ${sinRespaldo.join(" ")}`,
    ].join("\n"),
  );
}

// --- Rama de sincronización ------------------------------------------------

if (existeRama) {
  aviso(`La rama ${RAMA} ya existe en local: se reutiliza.`);
} else {
  paso(`Crear ${RAMA} desde ${RAMA_REMOTA}`);
  // --no-track: la rama es local; sin seguimiento, un `git push` sin destino
  // no puede apuntar al repo del upstream por accidente.
  const r = git(["branch", "--no-track", RAMA, RAMA_REMOTA], { heredar: true });
  if (r.status !== 0) morir(`No se pudo crear ${RAMA}.`);
}

if (ramaActual !== RAMA) {
  paso(`git switch ${RAMA}`);
  const r = git(["switch", RAMA], { heredar: true });
  if (r.status !== 0) morir(`No se pudo cambiar a ${RAMA}.`);
}

// --- Merge -----------------------------------------------------------------

paso(`git merge --no-edit ${RAMA_REMOTA}`);
const merge = git(["merge", "--no-edit", RAMA_REMOTA], { heredar: true });

if (merge.status !== 0) {
  const conflictos = (git(["diff", "--name-only", "--diff-filter=U"]).stdout || "").trim();
  if (conflictos) {
    console.error(`\n${rojo("✗ Hay conflictos: el merge queda en curso, sin tocar.")}`);
    console.error(`\nArchivos en conflicto:\n${conflictos}`);
    console.error(
      [
        "",
        "No se abrió ningún editor ni se resolvió nada a ciegas. Para cerrarlo:",
        "  1. Resuelve cada archivo a mano.",
        "  2. git add <archivo>   (o git add -A cuando esté todo)",
        "  3. git commit          (el mensaje del merge ya está preparado)",
        `  4. node scripts/sync-upstream.mjs --no-fetch   ${tenue("# reaplica el rebrand y cierra")}`,
        "",
        "Para abandonar el merge: git merge --abort",
      ].join("\n"),
    );
    process.exit(1);
  }
  morir("El merge falló sin conflictos de contenido. Revisa la salida de arriba.");
}

// --- Reponer lo que el upstream no trae ------------------------------------

const repuestas = [];
for (const rel of faltantes) {
  const abs = join(process.cwd(), rel);
  if (existsSync(abs)) continue;
  writeFileSync(abs, instantaneas.get(rel), "utf8");
  repuestas.push(rel);
}
if (repuestas.length > 0) {
  aviso(`Repuestas desde ${ramaActual}: ${repuestas.join(", ")}`);
}

// --- Rebrand ---------------------------------------------------------------

paso("node scripts/rebrand.mjs");
const rebrand = spawnSync(process.execPath, ["scripts/rebrand.mjs"], {
  stdio: "inherit",
  env: process.env,
});
if (rebrand.status !== 0) {
  morir("El rebrand falló; revisa la salida de arriba. El merge sigue en el árbol.");
}

// --- Commit del rebrand ----------------------------------------------------

paso("git add -A");
const add = git(["add", "-A"]);
if (add.status !== 0) morir(`No se pudo preparar el índice:\n${(add.stderr || "").trim()}`);

const hayAlgo = !gitOk(["diff", "--cached", "--quiet"]);
let commiteado = false;

if (hayAlgo) {
  paso(`git commit -m "${MENSAJE}"`);
  const commit = git(["commit", "-m", MENSAJE], { heredar: true });
  if (commit.status !== 0) {
    morir("El commit falló (¿un hook?). El merge y el rebrand siguen en el árbol para revisarlos.");
  }
  commiteado = true;
} else {
  aviso("El rebrand no cambió nada: no hay commit nuevo.");
}

// --- Verificación final ----------------------------------------------------

paso("node scripts/rebrand.mjs --check");
const check = spawnSync(process.execPath, ["scripts/rebrand.mjs", "--check"], {
  stdio: "inherit",
  env: process.env,
});
if (check.status !== 0) {
  morir(
    "La verificación final detectó deriva de marca: la rama no se puede dar por buena. Revisa la salida de --check.",
  );
}

// --- Resumen ---------------------------------------------------------------

const corto = gitTexto(["rev-parse", "--short", "HEAD"]);
const asunto = gitTexto(["log", "-1", "--pretty=%s"]);
const restante = gitTexto(["status", "--porcelain"]);

console.log(
  `\n${verde("✓")} ${commiteado ? "Sync aplicado" : "Ya al día"}: ${corto} ${tenue(asunto)}`,
);
if (restante) {
  aviso(`Quedan cambios sin confirmar:\n${restante}`);
}
console.log(
  [
    "",
    tenue("Siguiente paso (a mano, cuando revises el resultado):"),
    "  git switch main && git merge sync/upstream",
    "  git push origin main",
    "",
    tenue(`Nada se ha publicado: ${RAMA} sigue solo en local.`),
  ].join("\n"),
);
