/**
 * Validación cliente mínima del formulario de entrar. Pura: la usa la pantalla
 * de login y la prueban los unitarios. No sustituye la validación del servidor
 * (Better Auth decide si la contraseña es buena); solo evita un envío vacío o
 * con un correo que no lo es, y dice dónde está el problema.
 */

export type ErroresLogin = { email?: string; password?: string };

// Deliberadamente laxa: algo@algo.algo, sin espacios. El servidor es quien
// decide si el correo existe.
const CORREO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validarLogin(datos: { email: string; password: string }): ErroresLogin {
  const errores: ErroresLogin = {};
  const correo = datos.email.trim();
  if (!correo) errores.email = "Escribe tu correo.";
  else if (!CORREO_RE.test(correo)) errores.email = "Revisa el correo: parece que le falta algo.";
  if (!datos.password) errores.password = "Escribe tu contraseña.";
  return errores;
}

/** El primer campo con error, en el orden del formulario (para enfocarlo). */
export function primerCampoInvalido(errores: ErroresLogin): keyof ErroresLogin | null {
  if (errores.email) return "email";
  if (errores.password) return "password";
  return null;
}
