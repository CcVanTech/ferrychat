#!/usr/bin/env node
/**
 * Cambia el cliente (negocio) que atiende esta instancia.
 *
 * Un cliente = un Markdown en `docs/clientes/`. Antes de reemplazar, guarda
 * un backup del knowledge base y del perfil actuales en `docs/clientes/.backups/`,
 * para que un cambio equivocado no borre el trabajo del cliente anterior.
 *
 * Uso:
 *   node scripts/cambiar-cliente.mjs --list
 *   CRM_PASSWORD='...' node scripts/cambiar-cliente.mjs agencia-viajes-demo.md \
 *     --email dueno@negocio.com
 *   CRM_PASSWORD='...' node scripts/cambiar-cliente.mjs \
 *     --restore docs/clientes/.backups/2026-...json --email dueno@negocio.com
 *
 * Ojo: esta instancia es de UN negocio. Cambiar de cliente reemplaza el
 * conocimiento y el perfil; no crea dos negocios a la vez. Para clientes
 * reales, lo sano es una instancia (y una base) por negocio.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import {
  createSession,
  parseMarkdown,
  replaceClient,
  resumen,
} from "./cargar-cliente.mjs";

const DIR = resolve("docs/clientes");
const BACKUPS = resolve(DIR, ".backups");

function usage() {
  console.log(`
Uso:
  node scripts/cambiar-cliente.mjs --list
  node scripts/cambiar-cliente.mjs <archivo.md> [opciones]
  node scripts/cambiar-cliente.mjs --restore <backup.json> [opciones]

Opciones:
  --list                 Lista los clientes disponibles
  --restore <archivo>    Restaura un backup hecho por este script
  --no-backup            No guarda el cliente anterior antes de cambiar
  --dry-run              Solo muestra lo que cargaría
  --email <correo>       Correo del dueño (o CRM_EMAIL)
  --password <clave>     Contraseña (o CRM_PASSWORD)
  --base-url <url>       CRM (o CRM_BASE_URL; default http://localhost:3200)
  -h, --help             Esta ayuda
`);
}

function parseArgs(argv) {
  const args = {
    file: null,
    restore: null,
    list: false,
    backup: true,
    dryRun: false,
    email: process.env.CRM_EMAIL ?? "",
    password: process.env.CRM_PASSWORD ?? "",
    baseUrl: process.env.CRM_BASE_URL ?? "http://localhost:3200",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      usage();
      process.exit(0);
    } else if (a === "--list") {
      args.list = true;
    } else if (a === "--no-backup") {
      args.backup = false;
    } else if (a === "--dry-run") {
      args.dryRun = true;
    } else if (a === "--restore") {
      args.restore = argv[++i] ?? "";
    } else if (a === "--email") {
      args.email = argv[++i] ?? "";
    } else if (a === "--password") {
      args.password = argv[++i] ?? "";
    } else if (a === "--base-url") {
      args.baseUrl = argv[++i] ?? "";
    } else if (!a.startsWith("-") && !args.file) {
      args.file = a;
    } else {
      throw new Error(`Opción desconocida: ${a}`);
    }
  }
  args.baseUrl = args.baseUrl.replace(/\/+$/, "");
  return args;
}

async function listar() {
  const archivos = (await readdir(DIR))
    .filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
    .sort();
  if (archivos.length === 0) {
    console.log(`\nNo hay clientes en ${DIR}. Crea uno desde una plantilla.\n`);
    return;
  }
  console.log("\nClientes disponibles:\n");
  for (const archivo of archivos) {
    try {
      const md = await readFile(resolve(DIR, archivo), "utf8");
      const { profile, entries } = parseMarkdown(md);
      console.log(
        `  ${archivo.padEnd(34)} ${String(profile.name).padEnd(14)} ${entries.length} entradas`
      );
    } catch (err) {
      console.log(`  ${archivo.padEnd(34)} (no se pudo leer: ${err.message})`);
    }
  }
  console.log(
    "\nCambia con: node scripts/cambiar-cliente.mjs <archivo> --email ...\n"
  );
}

async function guardarBackup(api, nuevoArchivo) {
  const [kb, perfil] = await Promise.all([
    api("/api/kb"),
    api("/api/agent/profile"),
  ]);
  await mkdir(BACKUPS, { recursive: true });
  const slug = basename(nuevoArchivo, ".md").replace(/[^a-z0-9_-]+/gi, "-");
  const sello = new Date().toISOString().replace(/[:.]/g, "-");
  const path = resolve(BACKUPS, `${sello}-antes-de-${slug}.json`);
  await writeFile(
    path,
    JSON.stringify(
      {
        at: new Date().toISOString(),
        antesDe: nuevoArchivo,
        profile: perfil?.profile ?? null,
        entries: kb?.entries ?? [],
      },
      null,
      2
    )
  );
  return path;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.list || (!args.file && !args.restore)) {
    await listar();
    return;
  }
  if (args.dryRun && !args.file) {
    throw new Error("--dry-run necesita un archivo de cliente");
  }

  let md, profile, entries, origen;
  if (args.restore) {
    origen = resolve(args.restore);
    const data = JSON.parse(await readFile(origen, "utf8"));
    if (!data.profile || !Array.isArray(data.entries)) {
      throw new Error("El backup no tiene `profile` ni `entries`");
    }
    profile = data.profile;
    entries = data.entries;
  } else {
    origen = resolve(DIR, args.file);
    md = await readFile(origen, "utf8");
    ({ profile, entries } = parseMarkdown(md));
  }

  console.log(`\nCliente: ${origen}`);
  resumen(profile, entries);

  if (args.dryRun) {
    console.log("\n--dry-run: no se llamó al CRM.\n");
    return;
  }
  if (!args.email || !args.password) {
    throw new Error("Faltan --email y --password (o CRM_EMAIL / CRM_PASSWORD)");
  }

  const { api } = await createSession({
    baseUrl: args.baseUrl,
    email: args.email,
    password: args.password,
  });

  if (args.backup && args.file) {
    const path = await guardarBackup(api, args.file);
    console.log(`\n✓ Backup del cliente anterior: ${path}`);
  }

  const counts = await replaceClient(api, { profile, entries });
  console.log(
    `\n✓ Knowledge base reemplazado (${counts.deleted} → ${counts.created} entradas)`
  );
  console.log(`✓ Perfil: ${profile.name}`);
  console.log(
    "\nReinicia Nea para que el cambio sea inmediato, o espera ≤5 minutos (TTL).\n"
  );
}

main().catch((err) => {
  console.error(`\n✗ ${err.message}\n`);
  process.exit(1);
});
