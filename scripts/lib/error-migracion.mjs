/**
 * Qué decir cuando una migración falla, sin valores: `message`, `detail`,
 * `parameters` y `query` de Postgres pueden traer datos de la base.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const PISTAS = {
  ECONNREFUSED: "la base no acepta conexiones: revisa host, puerto y que Postgres esté arriba",
  ENOTFOUND: "el host de DATABASE_URL no existe",
  ERR_INVALID_URL: "DATABASE_URL no es una URL válida (postgresql://usuario:clave@host:5432/base)",
  "28P01": "usuario o clave de la base incorrectos",
  "3D000": "la base de datos indicada no existe",
  23502: "hay filas sin el valor que la migración exige",
  23503: "hay filas que apuntan a registros que no existen",
  23505: "hay filas duplicadas donde la migración exige unicidad",
  "42501": "el usuario de la base no tiene permisos suficientes",
  "42701": "la columna ya existe: ¿base modificada a mano?",
  "42P07": "la tabla o el índice ya existe: ¿base modificada a mano?",
};

const seguro = (v) => (typeof v === "string" && /^[\w.-]{1,80}$/.test(v) ? v : undefined);

/** Busca en los .sql la sentencia que falló. Lo que se imprime sale del archivo. */
function ubicar(consulta, carpeta) {
  if (typeof consulta !== "string" || !consulta.trim()) return null;
  try {
    for (const archivo of readdirSync(carpeta).filter((f) => f.endsWith(".sql")).sort()) {
      const sentencias = readFileSync(path.join(carpeta, archivo), "utf8").split("--> statement-breakpoint");
      const i = sentencias.findIndex((s) => s.trim() === consulta.trim());
      if (i >= 0) return { archivo, numero: i + 1, sql: sentencias[i] };
    }
  } catch {
    // Sin carpeta legible: se informa sin sentencia.
  }
  return null;
}

/** Lo que se arregla esperando. El resto (clave, base, SQL) falla a la primera. */
const TRANSITORIOS = new Set([
  "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EAI_AGAIN",
  "CONNECT_TIMEOUT", "CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED",
  "08000", "08003", "08006", "53300", "57P01", "57P02", "57P03",
]);

export function esFalloTransitorio(err) {
  for (let e = err, i = 0; e && typeof e === "object" && i < 5; e = e.cause, i++) {
    if (TRANSITORIOS.has(e.code)) return true;
    if (Array.isArray(e.errors) && e.errors.some((x) => TRANSITORIOS.has(x?.code))) return true;
  }
  return false;
}

export function describirFalloDeMigracion(err, carpeta) {
  const cadena = [];
  for (let e = err; e && typeof e === "object" && cadena.length < 5; e = e.cause) cadena.push(e);
  const primero = (...claves) => {
    for (const e of [...cadena].reverse()) for (const c of claves) if (seguro(e[c])) return e[c];
  };
  const codigo = primero("code");
  const campos = {
    error: primero("name") ?? "Error",
    codigo,
    esquema: primero("schema_name"),
    tabla: primero("table_name"),
    columna: primero("column_name"),
    restriccion: primero("constraint_name"),
  };
  const lineas = [Object.entries(campos).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(" ")];
  if (codigo && Object.hasOwn(PISTAS, codigo)) lineas.push(`pista: ${PISTAS[codigo]}`);
  const sitio = ubicar(cadena.find((e) => e.query)?.query, carpeta);
  if (sitio) {
    const sql = sitio.sql
      .replace(/^\s*--.*$/gm, "")
      .replace(/'(?:[^']|'')*'/g, "'?'")
      .trim();
    lineas.push(`migración: ${sitio.archivo} (sentencia ${sitio.numero})`, sql);
  }
  return lineas.join("\n");
}
