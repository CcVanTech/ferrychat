/**
 * Ayuda de sesión para los arneses E2E (`scripts/e2e-*.mjs`).
 *
 * Guarda la cookie de sesión por (URL base + correo) en un archivo con
 * permisos 600 dentro de `os.tmpdir()`, la valida con una petición barata
 * (`GET /api/auth/get-session`) antes de reutilizarla y solo si no vale inicia
 * sesión. Varios procesos pueden pedir la misma sesión a la vez: el primer
 * proceso toma un bloqueo, entra y escribe el archivo de forma atómica; los
 * demás esperan y reutilizan la cookie.
 *
 * Reglas:
 *  - Solo acepta bases en localhost/127.0.0.1 (o [::1]): nunca manda la cookie
 *    a una máquina remota.
 *  - Un 429 (la app permite 10 intentos de login por 10 min por IP) falla al
 *    momento con un mensaje claro; no duerme ni reintenta.
 *  - Nunca imprime la cookie ni el cuerpo de una respuesta de login.
 *
 * El nombre es `aux-sesion.mjs` y no `e2e-sesion.mjs` porque ese archivo ya
 * existe: es el guion E2E de la historia 073 (la sesión no se cae a los 7 días).
 */
import { createHash } from "node:crypto";
import {
  chmodSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

export const HOSTS_LOCALES = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Normaliza y valida la URL base. Rechaza cualquier host que no sea local:
 * la cookie de sesión de la app de pruebas no debe viajar fuera de la máquina.
 */
export function normalizarBase(base) {
  let url;
  try {
    url = new URL(String(base ?? ""));
  } catch {
    throw new Error(`URL base inválida: ${String(base)}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`URL base inválida (protocolo ${url.protocol}): ${url.origin}`);
  }
  if (!HOSTS_LOCALES.includes(url.hostname)) {
    throw new Error(
      `La sesión compartida de los E2E solo acepta localhost/127.0.0.1; no se usa ${url.hostname}.`
    );
  }
  return url.origin;
}

/** Huella estable de (URL base + correo); el correo no aparece en el nombre del archivo. */
export function huellaSesion(base, email) {
  const origin = normalizarBase(base);
  const correo = String(email ?? "").trim().toLowerCase();
  return createHash("sha256").update(`${origin}\n${correo}`).digest("hex").slice(0, 32);
}

/** Ruta del archivo de sesión dentro de `os.tmpdir()` (el `tmp` es inyectable en pruebas). */
export function rutaSesion(base, email, tmp = os.tmpdir()) {
  return path.join(tmp, "ferrychat-e2e-sesiones", `sesion-${huellaSesion(base, email)}.json`);
}

/** Convierte una cabecera `Cookie` en pares `{ nombre, valor }`. */
export function parsearCookie(cabecera) {
  if (!cabecera) return [];
  const pares = [];
  for (const parte of String(cabecera).split(";")) {
    const trozo = parte.trim();
    if (!trozo) continue;
    const i = trozo.indexOf("=");
    if (i <= 0) continue;
    pares.push({ nombre: trozo.slice(0, i).trim(), valor: trozo.slice(i + 1).trim() });
  }
  return pares;
}

function esBorrado(setCookie) {
  if (/;\s*max-age=0\s*(;|$)/i.test(setCookie)) return true;
  if (/;\s*expires=thu, 01 jan 1970/i.test(setCookie)) return true;
  return false;
}

/**
 * Mezcla cabeceras `Set-Cookie` sobre una cabecera `Cookie` existente.
 * Respeta borrados (`Max-Age=0` / época) y conserva el último valor por nombre.
 */
export function unirCookie(cabecera, setCookies = []) {
  const mapa = new Map(parsearCookie(cabecera).map((c) => [c.nombre, c.valor]));
  for (const raw of setCookies) {
    const texto = Array.isArray(raw) ? raw.join(";") : String(raw ?? "");
    const par = texto.split(";")[0]?.trim() ?? "";
    const i = par.indexOf("=");
    if (i <= 0) continue;
    const nombre = par.slice(0, i).trim();
    const valor = par.slice(i + 1).trim();
    if (!nombre) continue;
    if (esBorrado(texto) || valor === "") mapa.delete(nombre);
    else mapa.set(nombre, valor);
  }
  return [...mapa].map(([nombre, valor]) => `${nombre}=${valor}`).join("; ");
}

/** Lee las cabeceras `Set-Cookie` de una respuesta `fetch` de Node 20+. */
export function leerSetCookie(respuesta) {
  const cabeceras = respuesta?.headers;
  if (!cabeceras) return [];
  if (typeof cabeceras.getSetCookie === "function") return cabeceras.getSetCookie();
  if (typeof cabeceras.get === "function") {
    const raw = cabeceras.get("set-cookie");
    return raw ? [raw] : [];
  }
  return [];
}

/** `storageState` mínimo de Playwright para un contexto que use la cookie guardada. */
export function estadoDesdeCookie(base, cookie) {
  const url = new URL(normalizarBase(base));
  const cookies = parsearCookie(cookie).map((c) => ({
    name: c.nombre,
    value: c.valor,
    domain: url.hostname,
    path: "/",
    expires: -1,
    httpOnly: true,
    secure: url.protocol === "https:",
    sameSite: "Lax",
  }));
  return { cookies, origins: [] };
}

/** ¿La respuesta de `get-session` corresponde a una sesión viva de este correo? */
export function sesionVigente(cuerpo, email) {
  if (!cuerpo || typeof cuerpo !== "object") return false;
  if (!cuerpo.session) return false;
  const correo = cuerpo.user?.email;
  if (!correo) return false;
  return String(correo).trim().toLowerCase() === String(email ?? "").trim().toLowerCase();
}

/** Mensaje claro para un 429; nunca incluye la cookie ni datos secretos. */
export function mensaje429(base, email) {
  let origin = String(base);
  try {
    origin = normalizarBase(base);
  } catch {
    // si la base no era válida el error de base ya salió antes
  }
  return (
    `Demasiados intentos de inicio de sesión (HTTP 429) para ${email} en ${origin}. ` +
    "La app permite 10 intentos por 10 minutos por IP; espera unos minutos. " +
    "No se reintenta ni se duerme."
  );
}

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function conBloqueo(ruta, fn, { esperaMs = 60000, obsoletoMs = 120000 } = {}) {
  const candado = `${ruta}.lock`;
  const inicio = Date.now();
  for (;;) {
    try {
      const fd = openSync(candado, "wx", 0o600);
      try {
        writeFileSync(fd, `${process.pid}\n${Date.now()}\n`);
      } finally {
        closeSync(fd);
      }
      break;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      try {
        const st = statSync(candado);
        if (Date.now() - st.mtimeMs > obsoletoMs) {
          unlinkSync(candado);
          continue;
        }
      } catch {
        // el candado desapareció entre el EEXIST y el stat: se reintenta
      }
      if (Date.now() - inicio > esperaMs) {
        throw new Error(`Tiempo agotado esperando el bloqueo de sesión (${candado}).`);
      }
      await dormir(40);
    }
  }
  try {
    return await fn();
  } finally {
    try {
      unlinkSync(candado);
    } catch {
      // ya no existe
    }
  }
}

function leerCache(ruta, origin, correo) {
  try {
    const datos = JSON.parse(readFileSync(ruta, "utf8"));
    if (datos?.version !== 1 || datos.base !== origin) return null;
    if (String(datos.email ?? "").toLowerCase() !== correo) return null;
    if (typeof datos.cookie !== "string" || !datos.cookie.trim()) return null;
    // Asegura permisos 600 aunque el archivo viniera de otra versión.
    try {
      if ((statSync(ruta).mode & 0o077) !== 0) chmodSync(ruta, 0o600);
    } catch {
      // sin permisos para ajustar: se sigue usando la cookie validada
    }
    return { cookie: datos.cookie, creadaEn: datos.creadaEn ?? null };
  } catch {
    return null;
  }
}

function escribirCache(ruta, datos) {
  const carpeta = path.dirname(ruta);
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });
  try {
    chmodSync(carpeta, 0o700);
  } catch {
    // sistema sin chmod útil
  }
  const tmp = `${ruta}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(datos), { mode: 0o600, encoding: "utf8" });
    chmodSync(tmp, 0o600);
    renameSync(tmp, ruta);
    chmodSync(ruta, 0o600);
  } catch (error) {
    try {
      unlinkSync(tmp);
    } catch {
      // nada que limpiar
    }
    throw error;
  }
}

async function validarCookie(fetchImpl, origin, cookie, email) {
  let respuesta;
  try {
    respuesta = await fetchImpl(`${origin}/api/auth/get-session`, {
      method: "GET",
      headers: { accept: "application/json", cookie },
    });
  } catch (error) {
    throw new Error(`No se pudo validar la sesión de ${email} en ${origin}: ${error.message}`);
  }
  if (respuesta.status === 429) throw new Error(mensaje429(origin, email));
  if (!respuesta.ok) return false;
  let cuerpo = null;
  try {
    cuerpo = await respuesta.json();
  } catch {
    cuerpo = null;
  }
  return sesionVigente(cuerpo, email);
}

async function pedirAuth(fetchImpl, origin, ruta, datos, email) {
  let respuesta;
  try {
    respuesta = await fetchImpl(`${origin}/api/auth/${ruta}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", origin },
      body: JSON.stringify(datos),
    });
  } catch (error) {
    throw new Error(`No se pudo contactar ${origin}/api/auth/${ruta}: ${error.message}`);
  }
  if (respuesta.status === 429) throw new Error(mensaje429(origin, email));
  return respuesta;
}

/**
 * Opciones de `obtenerSesion`.
 * @typedef {Object} OpcionesSesion
 * @property {string} base URL de la app (solo localhost/127.0.0.1/[::1]).
 * @property {string} email Correo de la cuenta de pruebas.
 * @property {string} password Contraseña de la cuenta de pruebas.
 * @property {string} [nombre] Nombre usado si hay que crear la cuenta.
 * @property {boolean} [crear=true] Permitir sign-up si el login falla.
 * @property {string} [tmp] Carpeta temporal donde guardar la cookie.
 * @property {typeof fetch} [fetch] Implementación de fetch (para pruebas).
 * @property {number} [bloqueoEsperaMs] Espera máxima por el bloqueo.
 * @property {number} [obsoletoMs] Antigüedad a partir de la que un bloqueo es obsoleto.
 */

/**
 * Devuelve `{ cookie, origen }` donde `origen` es `"cache"` (cookie guardada
 * validada) o `"inicio"` (se acaba de iniciar sesión). Lanza un error claro si
 * la app responde 429 o si el login falla.
 *
 * @param {OpcionesSesion} [opciones]
 * @returns {Promise<{ cookie: string, origen: "cache" | "inicio" }>}
 */
export async function obtenerSesion(opciones = {}) {
  const {
    base,
    email,
    password,
    nombre,
    crear = true,
    tmp = os.tmpdir(),
    fetch: fetchImpl = globalThis.fetch,
    bloqueoEsperaMs = 60000,
    obsoletoMs = 120000,
  } = opciones;
  const origin = normalizarBase(base);
  const correo = String(email ?? "").trim().toLowerCase();
  if (!correo) throw new Error("Falta el correo para la sesión compartida.");
  if (!password) throw new Error(`Falta la contraseña para la sesión de ${correo}.`);
  if (typeof fetchImpl !== "function") throw new Error("No hay fetch disponible para la sesión compartida.");

  const ruta = rutaSesion(origin, correo, tmp);
  mkdirSync(path.dirname(ruta), { recursive: true, mode: 0o700 });

  return conBloqueo(
    ruta,
    async () => {
      const guardada = leerCache(ruta, origin, correo);
      if (guardada) {
        const vale = await validarCookie(fetchImpl, origin, guardada.cookie, correo);
        if (vale) return { cookie: guardada.cookie, origen: "cache" };
      }

      const cuerpoLogin = { email: correo, password };
      let respuesta = await pedirAuth(fetchImpl, origin, "sign-in/email", cuerpoLogin, correo);
      if (!respuesta.ok && crear) {
        const cuerpoAlta = { email: correo, password, name: nombre ?? correo };
        respuesta = await pedirAuth(fetchImpl, origin, "sign-up/email", cuerpoAlta, correo);
      }
      if (!respuesta.ok) {
        let detalle = "";
        try {
          const texto = await respuesta.text();
          detalle = texto ? ` ${texto.replace(/\s+/g, " ").slice(0, 200)}` : "";
        } catch {
          detalle = "";
        }
        throw new Error(
          `No se pudo iniciar sesión como ${correo} en ${origin}: HTTP ${respuesta.status}.${detalle}`
        );
      }
      const cookie = unirCookie("", leerSetCookie(respuesta));
      if (!cookie) {
        throw new Error(`El inicio de sesión de ${correo} en ${origin} no devolvió cookie de sesión.`);
      }
      escribirCache(ruta, {
        version: 1,
        base: origin,
        email: correo,
        cookie,
        creadaEn: new Date().toISOString(),
      });
      return { cookie, origen: "inicio" };
    },
    { esperaMs: bloqueoEsperaMs, obsoletoMs }
  );
}

/** Aplica la cookie de sesión a un contexto de Playwright (páginas y `ctx.request`). */
export async function aplicarSesion(ctx, base, cookie) {
  const origin = normalizarBase(base);
  const cookies = parsearCookie(cookie).map((c) => ({
    name: c.nombre,
    value: c.valor,
    url: origin,
  }));
  if (cookies.length) await ctx.addCookies(cookies);
}
