/**
 * Contraseña olvidada, desde la terminal del contenedor:
 *
 *   read -rs NEW_PASSWORD; export NEW_PASSWORD
 *   node restablecer-contrasena.mjs correo@ejemplo.com
 *
 * En el repositorio: `pnpm run-ts scripts/restablecer-contrasena.ts <correo>`.
 * La contraseña va por variable de entorno para no quedar en `ps` ni en el
 * historial.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/lib/db/schema";
import { restablecerContrasena } from "@/lib/auth/restablecer-contrasena";

const correo = process.argv[2];
const contrasena = process.env.NEW_PASSWORD;
const url = process.env.DATABASE_URL;
if (!correo || !contrasena || !url) {
  console.error("Uso: NEW_PASSWORD=… node restablecer-contrasena.mjs <correo>  (con DATABASE_URL)");
  process.exit(2);
}

const sql = postgres(url, { max: 1, connection: { TimeZone: "UTC" } });
try {
  const hecho = await restablecerContrasena(drizzle(sql, { schema }), correo, contrasena);
  console.log(hecho ? "Contraseña cambiada y sesiones cerradas." : "No hay una cuenta con ese correo.");
  process.exitCode = hecho ? 0 : 1;
} catch (err) {
  console.error(err instanceof Error && err.message.startsWith("La contraseña") ? err.message : "No se pudo cambiar: revisa DATABASE_URL y que la base esté arriba.");
  process.exitCode = 1;
} finally {
  await sql.end();
}
