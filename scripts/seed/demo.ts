/**
 * CLI del seed demo: `pnpm seed` (local) o `node seed-demo.mjs` dentro
 * del contenedor. Acepta --force para recargar aunque haya datos.
 * Se bundlea con esbuild (alias @ → ./src).
 */
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { seedDemo, isDomainEmpty, demoPorClave } from "@/server/seed/demo";

function loadEnvVar(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  try {
    const env = readFileSync(".env", "utf8");
    const line = env.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim();
  } catch {
    return undefined;
  }
}

const url = loadEnvVar("DATABASE_URL");
if (!url) {
  console.error("[seed] DATABASE_URL no está definida");
  process.exit(1);
}

const sql = postgres(url, { max: 1, ...PG_CONNECTION_OPTIONS });
const db = drizzle(sql, { schema });

const orgs = await db.select().from(schema.organization).limit(1);
const org = orgs[0];
if (!org) {
  console.error(
    "[seed] No hay organización: regístrate primero en la app y vuelve a correr el seed"
  );
  await sql.end();
  process.exit(1);
}

const force = process.argv.includes("--force");
const reset = process.argv.includes("--reset");
const iCliente = process.argv.indexOf("--cliente");
const cliente = iCliente === -1 ? undefined : process.argv[iCliente + 1];
const demo = demoPorClave(cliente);

if (!reset && !force && !(await isDomainEmpty(db, org.id))) {
  console.error(
    "[seed] La organización ya tiene datos. Usa --reset (borra los datos de dominio y siembra) o --force."
  );
  await sql.end();
  process.exit(1);
}

const result = await seedDemo(db, org.id, demo, { reset });
console.log(
  `[seed] ${demo.nombre} cargada: ${result.contacts} contactos, ${result.kbEntries} entradas de KB, ` +
    `${result.categorias} categorías, ${result.articulos} artículos, ${result.pedidos} pedidos y 1 corrida de ejemplo`
);
await sql.end();
process.exit(0);
