/**
 * 129 — Toda cuenta dada de alta en Ajustes → Equipo entra con una contraseña
 * temporal y debe crear la suya. Los guiones lo hacen por la vía real: dan de
 * alta con `temporalDe(clave)`, entran y la cambian por `clave`.
 *
 * Cuenta un inicio de sesión y un `change-password` del límite de 10 por 10 min.
 */
import { leerSetCookie, unirCookie } from "./aux-sesion.mjs";

export const temporalDe = (clave) => `${clave}-temporal`;

/**
 * `post(ruta, cuerpo)` usa el cliente del guion (que guarda cookies) y devuelve
 * el estado HTTP. El cliente queda con la sesión de la contraseña definitiva.
 */
export async function primeraEntrada(post, correo, clave) {
  const temporal = temporalDe(clave);
  const entrada = await post("/api/auth/sign-in/email", { email: correo, password: temporal });
  if (entrada !== 200) return entrada;
  return post("/api/auth/change-password", { currentPassword: temporal, newPassword: clave });
}

/** Lo mismo sin cliente propio: devuelve la cabecera `Cookie` de la sesión. */
export async function cookieDePrimeraEntrada(base, correo, clave) {
  let cookie = "";
  const estado = await primeraEntrada(async (ruta, cuerpo) => {
    const res = await fetch(`${base}${ruta}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(cuerpo),
    });
    cookie = unirCookie(cookie, leerSetCookie(res));
    return res.status;
  }, correo, clave);
  if (estado !== 200) throw new Error(`primera entrada de ${correo}: HTTP ${estado}`);
  return cookie;
}
