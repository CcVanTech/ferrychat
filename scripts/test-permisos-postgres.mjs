#!/usr/bin/env node
/**
 * 098 — Pruebas focalizadas de permisos contra un PostgreSQL 16 temporal
 * (contenedor desechable, se borra siempre) con todas las migraciones.
 *
 *   node scripts/test-permisos-postgres.mjs
 *   PERMISOS_TEST_DATABASE_URL=postgres://... node scripts/test-permisos-postgres.mjs --db-existente
 *
 * Nunca lee .env ni DATABASE_URL: la base es sintética y se destruye al salir.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";

const argv = process.argv.slice(2);
const usarExistente = argv.includes("--db-existente");
const nombre = `ferrychat-permisos-${process.pid}`;
let contenedor = null;
let url = process.env.PERMISOS_TEST_DATABASE_URL ?? null;

function correr(cmd, args, env = process.env) {
  const r = spawnSync(cmd, args, { stdio: "inherit", env });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function limpiar() {
  if (!contenedor) return;
  spawnSync("docker", ["rm", "-f", contenedor], { stdio: "ignore" });
  contenedor = null;
}
process.on("SIGINT", () => { limpiar(); process.exit(130); });
process.on("SIGTERM", () => { limpiar(); process.exit(130); });
process.on("exit", limpiar);

try {
  if (!url) {
    assert.ok(!usarExistente, "Falta PERMISOS_TEST_DATABASE_URL con --db-existente");
    const tieneDocker = spawnSync("docker", ["--version"], { stdio: "ignore" }).status === 0;
    assert.ok(tieneDocker, "Sin Docker y sin PERMISOS_TEST_DATABASE_URL no hay PostgreSQL 16 temporal");
    const arranque = spawnSync(
      "docker",
      [
        "run", "--rm", "-d", "--name", nombre,
        "-e", "POSTGRES_PASSWORD=ferrypermisos",
        "-e", "POSTGRES_USER=postgres",
        "-e", "POSTGRES_DB=ferry_permisos",
        "-p", "127.0.0.1:0:5432",
        "postgres:16-alpine",
      ],
      { encoding: "utf8" }
    );
    if (arranque.error) throw arranque.error;
    assert.equal(arranque.status, 0, `No se pudo crear el PostgreSQL temporal: ${arranque.stderr}`);
    contenedor = nombre;

    let listo = false;
    for (let i = 0; i < 80; i++) {
      const r = spawnSync("docker", ["exec", nombre, "pg_isready", "-U", "postgres", "-d", "ferry_permisos"], { stdio: "ignore" });
      if (r.status === 0) { listo = true; break; }
      await esperar(500);
    }
    assert.ok(listo, "El PostgreSQL temporal no quedó listo a tiempo");

    const puerto = spawnSync("docker", ["port", nombre, "5432/tcp"], { encoding: "utf8" });
    assert.equal(puerto.status, 0, puerto.stderr);
    const m = /127\.0\.0\.1:(\d+)/.exec(puerto.stdout);
    assert.ok(m, `No se pudo leer el puerto temporal: ${puerto.stdout}`);
    url = `postgresql://postgres:ferrypermisos@127.0.0.1:${m[1]}/ferry_permisos`;
  }

  const entornoBase = {
    ...process.env,
    DATABASE_URL: url,
    MIGRATIONS_DIR: path.resolve("drizzle"),
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "permisos-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "permisos-test",
  };

  const migracion = correr(process.execPath, ["scripts/migrate.mjs"], entornoBase);
  assert.equal(migracion, 0, "Fallaron las migraciones en la base temporal");

  const vitest = correr(
    process.execPath,
    [
      "node_modules/vitest/vitest.mjs", "run",
      "tests/unit/permisos-migracion-postgres.test.ts",
      "tests/unit/permisos-gestion-postgres.test.ts",
      "tests/unit/permisos-efectivos-postgres.test.ts",
      "tests/unit/permisos-identidad.test.ts",
      "tests/unit/permisos-http-postgres.test.ts",
      "tests/unit/permisos-alta-postgres.test.ts",
      "tests/unit/cuentas-equipo-postgres.test.ts",
      "tests/unit/actividad-postgres.test.ts",
      "tests/unit/actividad-constancia-postgres.test.ts",
      "--no-file-parallelism", "--maxWorkers=1",
    ],
    {
      ...entornoBase,
      DATABASE_URL: url,
      PERMISOS_TEST_DATABASE_URL: url,
      NODE_ENV: "test",
    }
  );
  process.exitCode = vitest === 0 ? 0 : 1;
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  limpiar();
}
