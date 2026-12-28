/** 129 — Validación y mensajes del cambio de contraseña. Puro: lo usan la pantalla y las pruebas. */
/** Better Auth cifra en NFKC: «ａｂｃ» y «abc» son la misma contraseña. */
export function mismaContrasena(a: unknown, b: unknown): boolean {
  return typeof a === "string" && typeof b === "string" && a.normalize("NFKC") === b.normalize("NFKC");
}

export function validarCambio({ actual, nueva, repetida }: { actual: string; nueva: string; repetida: string }): string | null {
  if (!actual) return "Escribe tu contraseña actual";
  if (nueva.length < 8 || nueva.length > 128) return "La contraseña debe tener entre 8 y 128 caracteres";
  if (nueva !== repetida) return "Las contraseñas nuevas no coinciden";
  if (mismaContrasena(nueva, actual)) return "La contraseña nueva debe ser distinta de la actual";
  return null;
}

/** El texto del proveedor va en inglés: solo se traduce el código, nunca se repite. */
export function errorDeCambio(fallo: { status?: number; code?: string }): string {
  if (fallo.status === 429) return "Demasiados intentos. Espera unos minutos.";
  if (fallo.code === "INVALID_PASSWORD") return "La contraseña actual no es correcta";
  if (fallo.code === "PASSWORD_UNCHANGED") return "La contraseña nueva debe ser distinta de la actual";
  if (fallo.code === "PASSWORD_BUSY") return "Hay otro cambio de contraseña en curso. Inténtalo de nuevo.";
  if (fallo.status === 401) return "Tu sesión terminó. Vuelve a entrar.";
  return "No se pudo cambiar la contraseña";
}
