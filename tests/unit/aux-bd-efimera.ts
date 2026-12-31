import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import postgres from "postgres";

/**
 * Una base NUEVA por corrida en un servidor Postgres local: se crea con un
 * nombre irrepetible, se migra, se comprueba que está vacía y al terminar se
 * borra esa y ninguna otra. Nunca escribe en una base que ya existiera.
 */
export type BdEfimera = { url: string; borrar: () => Promise<void> };

const PREFIJO = "ferry_vt_";

export async function crearBdEfimera(servidor: string): Promise<BdEfimera> {
  const u = new URL(servidor);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) {
    throw new Error("POSTGRES_PRUEBAS_URL tiene que ser un servidor local");
  }
  const nombre = `${PREFIJO}${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
  u.pathname = `/${nombre}`;
  const url = u.toString();
  const admin = postgres(servidor, { max: 1, onnotice: () => {} });
  // Si el nombre existiera, CREATE falla: no se reutiliza nada.
  await admin.unsafe(`CREATE DATABASE "${nombre}"`);
  const borrar = async () => {
    await admin.unsafe(`DROP DATABASE IF EXISTS "${nombre}" WITH (FORCE)`);
    await admin.end({ timeout: 2 });
  };
  try {
    execFileSync(process.execPath, ["scripts/migrate.mjs"], {
      env: { ...process.env, DATABASE_URL: url, MIGRATIONS_DIR: path.resolve("drizzle") },
      stdio: "pipe",
    });
    const prueba = postgres(url, { max: 1, onnotice: () => {} });
    const [f] = await prueba`select current_database() as bd, (select count(*)::int from organization) as n`;
    await prueba.end({ timeout: 2 });
    if (f?.bd !== nombre || f.n !== 0) throw new Error("La base efímera no quedó como se esperaba");
  } catch (err) {
    await borrar();
    throw err;
  }
  process.env.DATABASE_URL = url;
  return { url, borrar };
}
