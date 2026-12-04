#!/usr/bin/env node
/**
 * Reaplica el rebautizo Vocero → FerryChat tras sincronizar con el upstream.
 *
 * Es idempotente: sobre un repo ya rebautizado no toca nada. El histórico
 * (`specs/`, `CHANGELOG.md`, `docs/bitacora-*`, `docs/plan-*`, `drizzle/`) no
 * se procesa nunca; las referencias legítimas al upstream (Vocero Cloud,
 * vocerocrm.com, cabeceras `x-vocero-*`, la ruta `/vocero/dispatch`, el logo
 * «v» y las claves de tema) quedan protegidas línea a línea.
 *
 * Uso:
 *   node scripts/rebrand.mjs          # reescribe lo que haga falta
 *   node scripts/rebrand.mjs --check  # no escribe; sale 1 si habría cambios
 *
 * Guía: docs/rebrand-ferrychat.md
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, renameSync } from "node:fs";
import { join, relative, extname, sep } from "node:path";

const RAIZ = process.cwd();
const CHECK = process.argv.includes("--check");

// --- Qué se procesa -------------------------------------------------------

// Carpetas recorridas por completo (si existen).
const CARPETAS = ["src", "tests", "scripts", "plugin", "docs/clientes"];

// Carpetas con un solo nivel y una extensión concreta.
const CARPETAS_PLANAS = [
  ["public/fondo-chat", ".svg"],
  [".github/workflows", ".yml"],
];

// Archivos sueltos (si existen).
const ARCHIVOS = [
  "public/sw.js",
  "README.md",
  "INSTALL-IA.md",
  "AGENTS.md",
  "CLAUDE.md",
  "docs/openapi.json",
  ".env.example",
  "Dockerfile",
  "docker-compose.yml",
  "docker-compose.dev.yml",
  "render.yaml",
  "fly.toml",
  "railway.toml",
  ".specify/memory/constitution.md",
  "tailwind.config.ts",
  "package.json",
];

// --- Qué nunca se toca ----------------------------------------------------

const EXT_BINARIAS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico",
  ".woff", ".woff2", ".ttf", ".otf", ".eot", ".pdf", ".zip", ".gz",
  ".mp3", ".mp4", ".mov", ".webm", ".db", ".sqlite",
]);

function esHistorico(rel) {
  const r = rel.split(sep).join("/");
  if (r.startsWith("specs/") || r.startsWith("drizzle/")) return true;
  if (r === "CHANGELOG.md" || r === "LICENSE") return true;
  if (r === "pnpm-lock.yaml" || r === "tsconfig.tsbuildinfo") return true;
  if (r.startsWith("docs/bitacora")) return true; // docs/bitacora-*.md y docs/bitacora-2.2/
  if (r.startsWith("docs/plan-")) return true;
  if (r.startsWith("docs/062/")) return true;
  return false;
}

// Archivos que se saltan enteros porque contienen identificadores permitidos
// (logo «v», claves de tema, canarios de formato y contratos con el upstream).
const SALTAR_ENTERO = new Set([
  "src/lib/brand.ts",
  "src/lib/favicon.ts",
  "src/components/brand-mark.tsx",
  "src/server/app-icon.tsx",
  "src/app/(auth)/layout.tsx",
  "src/lib/temas.ts",
  "tests/unit/reset-password.test.ts",
  "tests/unit/olvido-contrato.test.ts",
  // Las propias herramientas del rebautizo definen el mapeo: no se reescriben.
  "scripts/rebrand.mjs",
  // El sync nombra el upstream a propósito, incluida su URL real.
  "scripts/sync-upstream.mjs",
  "tests/unit/marca-sin-vocero.test.ts",
  "docs/rebrand-ferrychat.md",
]);

// --- Patrones protegidos (la línea queda EXACTA) --------------------------
//
// Todo lo que sea referencia legítima al upstream o al contrato compartido:
// cabeceras del despacho, la ruta del cerebro, Vocero Cloud, el sitio
// vocerocrm.com, el logo «v», las claves de tema y el canario del formato de
// hash. También las rutas históricas (`vocero-core`) y las frases de la guía
// de diseño/histórico que hablan del nombre original (ver la guía).
const PROTEGIDO = new RegExp(
  [
    "x-vocero",
    "\\/vocero\\/dispatch",
    "vocero\\s*cloud",
    "vocerocrm",
    "canario-de-formato-vocero",
    "vocero-core",
    "isVoceroName",
    "voceroFaviconSvg",
    "marcaVocero",
    '"vocero"',
    '"vocero-oscuro"',
    "(?:^|[^\\w-])vocero\\s*:", // clave de objeto `vocero:` / `vocero-oscuro:`
    "heredado de Vocero",
    "originó a Vocero",
    "se llame Vocero",
    "la marca Vocero",
    "de la marca Vocero",
  ].join("|"),
  "i",
);

// --- Reemplazos en orden (solo en líneas no protegidas) --------------------

const REEMPLAZOS = [
  [/VOCERO_CRM_VERSION/g, "FERRYCHAT_VERSION"],
  [/VOCERO_API_KEY/g, "FERRYCHAT_API_KEY"],
  [/VOCERO_MCP_URL/g, "FERRYCHAT_MCP_URL"],
  [/VOCERO_/g, "FERRYCHAT_"],
  [/vocero-crm/g, "ferrychat"],
  [/Vocero CRM/g, "FerryChat"],
  [/Vocero/g, "FerryChat"],
  [/vocero/g, "ferrychat"],
  [/VOCERO/g, "FERRYCHAT"],
];

// --- Renames de ruta ------------------------------------------------------

const RENAMES = [
  ["vocero-entrypoint.sh", "ferrychat-entrypoint.sh"],
  ["plugin/vocero", "plugin/ferrychat"],
  [
    "plugin/ferrychat/skills/configurar-vocero",
    "plugin/ferrychat/skills/configurar-ferrychat",
  ],
];

// --- Recolección ----------------------------------------------------------

function recorrer(dirAbs, acc) {
  let entradas;
  try {
    entradas = readdirSync(dirAbs, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entradas) {
    if (e.name === "node_modules" || e.name === ".git" || e.name === ".next") continue;
    const abs = join(dirAbs, e.name);
    if (e.isDirectory()) recorrer(abs, acc);
    else if (e.isFile()) acc.push(abs);
  }
}

function candidatos() {
  const acc = [];
  for (const c of CARPETAS) {
    const abs = join(RAIZ, c);
    if (existsSync(abs)) recorrer(abs, acc);
  }
  for (const [dir, ext] of CARPETAS_PLANAS) {
    const abs = join(RAIZ, dir);
    if (!existsSync(abs)) continue;
    for (const n of readdirSync(abs)) {
      if (n.endsWith(ext)) acc.push(join(abs, n));
    }
  }
  for (const f of ARCHIVOS) {
    const abs = join(RAIZ, f);
    if (existsSync(abs)) acc.push(abs);
  }
  // docs/*.md (solo el primer nivel).
  const docsDir = join(RAIZ, "docs");
  if (existsSync(docsDir)) {
    for (const n of readdirSync(docsDir)) {
      if (n.endsWith(".md")) acc.push(join(docsDir, n));
    }
  }
  return [...new Set(acc)];
}

function esProcesable(abs) {
  const rel = relative(RAIZ, abs);
  if (rel.startsWith("..")) return false;
  if (esHistorico(rel)) return false;
  const posix = rel.split(sep).join("/");
  if (SALTAR_ENTERO.has(posix)) return false;
  if (EXT_BINARIAS.has(extname(abs).toLowerCase())) return false;
  try {
    if (statSync(abs).size > 1024 * 1024) return false;
  } catch {
    return false;
  }
  return true;
}

function reescribirLinea(linea) {
  if (PROTEGIDO.test(linea)) return linea;
  let salida = linea;
  for (const [re, valor] of REEMPLAZOS) salida = salida.replace(re, valor);
  return salida;
}

// --- Ejecución ------------------------------------------------------------

const cambios = []; // { rel, lineas }

for (const abs of candidatos().sort()) {
  if (!esProcesable(abs)) continue;
  let texto;
  try {
    texto = readFileSync(abs, "utf8");
  } catch {
    continue;
  }
  if (texto.includes("\u0000")) continue; // binario
  const original = texto.split("\n");
  const nuevo = original.map(reescribirLinea);
  let lineas = 0;
  for (let i = 0; i < original.length; i++) if (original[i] !== nuevo[i]) lineas++;
  if (lineas > 0) {
    cambios.push({ abs, rel: relative(RAIZ, abs).split(sep).join("/"), lineas, texto: nuevo.join("\n") });
  }
}

// Renames pendientes. Se aplican DESPUÉS de reescribir: los cambios se
// calculan con las rutas viejas, y mover antes dejaría los `write` sin destino.
const renames = [];
for (const [desde, hasta] of RENAMES) {
  const absDesde = join(RAIZ, desde);
  const absHasta = join(RAIZ, hasta);
  if (existsSync(absDesde) && !existsSync(absHasta)) renames.push({ desde, hasta });
}

const totalLineas = cambios.reduce((n, c) => n + c.lineas, 0);

if (CHECK) {
  for (const c of cambios) console.log(`${c.rel}: ${c.lineas} línea(s)`);
  for (const r of renames) console.log(`${r.desde} → ${r.hasta}`);
  if (cambios.length === 0 && renames.length === 0) {
    console.log("Sin cambios: la marca ya está aplicada.");
    process.exit(0);
  }
  console.log(
    `\nDeriva: ${cambios.length} archivo(s), ${totalLineas} línea(s), ${renames.length} rename(s). Ejecuta \`node scripts/rebrand.mjs\`.`,
  );
  process.exit(1);
}

for (const c of cambios) writeFileSync(c.abs, c.texto, "utf8");
// Los renames se repiten hasta que no quede ninguno: el destino de uno puede
// estar dentro del árbol movido por otro (`plugin/vocero` → `plugin/ferrychat`
// esconde la skill `configurar-vocero`). En una sola pasada la skill quedaba
// sin renombrar y el primer sync la commiteaba a medias.
let quedanRenames = true;
while (quedanRenames) {
  quedanRenames = false;
  for (const [desde, hasta] of RENAMES) {
    const absDesde = join(RAIZ, desde);
    const absHasta = join(RAIZ, hasta);
    if (!existsSync(absDesde) || existsSync(absHasta)) continue;
    renames.push({ desde, hasta });
    renameSync(absDesde, absHasta);
    quedanRenames = true;
  }
}

for (const c of cambios) console.log(`${c.rel}: ${c.lineas} línea(s)`);
for (const r of renames) console.log(`${r.desde} → ${r.hasta}`);

if (cambios.length === 0 && renames.length === 0) {
  console.log("Sin cambios: la marca ya está aplicada.");
} else {
  console.log(`\nRebautizado: ${cambios.length} archivo(s), ${totalLineas} línea(s), ${renames.length} rename(s).`);
}
