/**
 * Spec 100 — Abre la simulación de Campañas sin `.env` ni base de datos:
 * `node scripts/demo-campanas.mjs [puerto]` → http://127.0.0.1:3147/demo/campanas
 *
 * Los valores de abajo son ficticios: solo pasan la validación de arranque. La
 * base apunta a un puerto cerrado, así que los avisos «[boot]/[webhooks] …
 * falló» de la consola son esperables y no hay nada a lo que escribir.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

const archivoEnv = [".env", ".env.local", ".env.development", ".env.development.local"].find((f) => existsSync(f));
if (archivoEnv) {
  console.error(`Hay un ${archivoEnv}: este lanzador no usa configuración real. Usa \`WA_MOCK_ENABLED=true pnpm dev\` y abre /demo/campanas.`);
  process.exit(1);
}

const puerto = process.argv[2] ?? "3147";
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");

console.log(`Simulación de Campañas: http://127.0.0.1:${puerto}/demo/campanas`);

spawn(process.execPath, [next, "dev", "--turbopack", "-H", "127.0.0.1", "-p", puerto], {
  stdio: "inherit",
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NEXT_TELEMETRY_DISABLED: "1",
    WA_MOCK_ENABLED: "true",
    APP_BASE_URL: `http://127.0.0.1:${puerto}`,
    DATABASE_URL: "postgres://demo:demo@127.0.0.1:1/demo",
    BETTER_AUTH_SECRET: "demo-local-sin-valor-real",
    ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "demo-local",
  },
}).on("exit", (codigo) => process.exit(codigo ?? 0));
