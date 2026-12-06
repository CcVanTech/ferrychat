#!/usr/bin/env node
/**
 * Ejecutor genérico de scripts TypeScript/ESM del repo.
 *
 *   pnpm run-ts <archivo.ts|.mjs> [args…]
 *
 * Empaqueta el archivo con esbuild (alias `@` → ./src) a `.tmp-<nombre>-<pid>.mjs`
 * en la raíz (ya ignorado por `.tmp-*.mjs`; debe vivir aquí para que los
 * paquetes externos se resuelvan desde node_modules), lo ejecuta con
 * `node --env-file=.env` si existe `.env`, pasa los argumentos y borra el
 * temporal siempre (éxito, fallo o Ctrl+C).
 */
import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(raiz);

const BANNER_REQUIRE =
  "import { createRequire } from 'module'; const require = createRequire(import.meta.url);";

/** Opciones por archivo; lo no listado usa `externos: true`, aviso y sin banner. */
const OPCIONES = {
  "scripts/seed/demo.ts": { externos: true, logLevel: "info" },
  "scripts/doctor.ts": { externos: false, banner: BANNER_REQUIRE },
  "scripts/init-env.ts": { externos: false },
  "scripts/test-pedidos-postgres.mjs": { externos: true },
};

const [entrada, ...args] = process.argv.slice(2);
if (!entrada) {
  console.error("Uso: pnpm run-ts <archivo.ts|.mjs> [args…]");
  process.exit(2);
}
if (!existsSync(entrada)) {
  console.error(`No existe el archivo: ${entrada}`);
  process.exit(2);
}

const clave = path.relative(raiz, path.resolve(entrada)).split(path.sep).join("/");
const o = { externos: true, logLevel: "warning", ...OPCIONES[clave] };
const salida = `.tmp-${path.basename(entrada).replace(/\.[^.]+$/, "")}-${process.pid}.mjs`;

let limpio = false;
function limpiar() {
  if (limpio) return;
  limpio = true;
  rmSync(salida, { force: true });
}
process.on("exit", limpiar);
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(s, () => {
    limpiar();
    process.exit(130);
  });
}

try {
  await build({
    entryPoints: [entrada],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: salida,
    alias: { "@": "./src" },
    logLevel: o.logLevel,
    ...(o.externos ? { packages: "external" } : {}),
    ...(o.banner ? { banner: { js: o.banner } } : {}),
  });
} catch {
  // esbuild ya imprimió los errores
  process.exit(1);
}

const flags = existsSync(".env") ? ["--env-file=.env"] : [];
const hijo = spawn(process.execPath, [...flags, salida, ...args], { stdio: "inherit" });
// Ctrl+C también llega al hijo por el grupo de procesos; basta con esperar su cierre.
hijo.on("close", (codigo, senal) => {
  limpiar();
  process.exit(codigo ?? (senal ? 130 : 1));
});
hijo.on("error", (e) => {
  console.error(`No se pudo ejecutar el script: ${e.message}`);
  process.exit(1);
});
