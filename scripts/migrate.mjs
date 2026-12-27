/**
 * Migraciones al ARRANQUE del contenedor (no en pre-deploy: el pre-deploy de
 * plataformas como Coolify corre en el contenedor viejo). Se bundlea con
 * esbuild dentro de la imagen y corre antes de `node server.js`.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { describirFalloDeMigracion, esFalloTransitorio } from "./lib/error-migracion.mjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] DATABASE_URL no está definida");
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
// En la imagen `drizzle/` va al lado; en el repositorio, un nivel arriba.
const migrationsFolder =
  process.env.MIGRATIONS_DIR ??
  [path.join(here, "drizzle"), path.join(here, "..", "drizzle")].find((c) => existsSync(c)) ??
  path.join(here, "drizzle");
if (!existsSync(path.join(migrationsFolder, "meta", "_journal.json"))) {
  console.error(`[migrate] no encuentro las migraciones en ${migrationsFolder} (ajusta MIGRATIONS_DIR)`);
  process.exit(1);
}

const maxAttempts = 15;
/** Clave fija del advisory lock (la 874201 es la del primer registro). */
const BLOQUEO_DE_MIGRACION = 874202;
for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  // TimeZone UTC: invariante de tiempo del proyecto (ver src/lib/db/index.ts).
  let sql;
  try {
    // Dentro del try: una URL inválida lanza un error que incluye la clave.
    sql = postgres(url, {
      max: 1,
      onnotice: () => {},
      connection: { TimeZone: "UTC" },
    });
    // Dos arranques a la vez no migran a la par. Es un bloqueo de SESIÓN: si
    // quien lo tiene muere, Postgres lo suelta al cerrarse su conexión.
    await sql`select pg_advisory_lock(${BLOQUEO_DE_MIGRACION})`;
    await migrate(drizzle(sql), { migrationsFolder });
    console.log("[migrate] migraciones aplicadas");
    await sql.end();
    process.exit(0);
  } catch (err) {
    await sql?.end().catch(() => {});
    const transitorio = esFalloTransitorio(err);
    if (!transitorio || attempt === maxAttempts) {
      const titulo = transitorio ? "la base no respondió tras varios intentos" : "error permanente, no se reintenta";
      console.error(`[migrate] ${titulo}:\n${describirFalloDeMigracion(err, migrationsFolder)}`);
      process.exit(1);
    }
    console.log(
      `[migrate] BD no lista (intento ${attempt}/${maxAttempts}), reintento en 2s…\n${describirFalloDeMigracion(err, migrationsFolder)}`
    );
    await new Promise((r) => setTimeout(r, 2000));
  }
}
