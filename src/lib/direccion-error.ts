/**
 * 091 — Mensaje claro para los errores del servidor al crear/editar una
 * dirección. La UI de la ficha llama a las rutas de T1 y muestra aquí el
 * resultado: un 422 ya trae un mensaje claro (`invalid_params`,
 * `invalid_address`, calle vacía…); un 404 y un 5xx se explican sin soltar el
 * detalle técnico. Puro y sin React, para probarlo sin navegador.
 */

export type ErrorServidorDireccion = {
  /** Código HTTP; ausente cuando la petición no llegó (red caída). */
  status?: number;
  /** `error.code` del cuerpo de la API interna. */
  code?: string | null;
  /** `error.message` del cuerpo de la API interna. */
  message?: string | null;
};

export function mensajeErrorDireccion(e: ErrorServidorDireccion): string {
  if (e.status === undefined) {
    return "No se pudo guardar. Revisa tu conexión y vuelve a intentar.";
  }
  if (e.status >= 500) {
    return "El servidor no pudo guardar la dirección. Intenta de nuevo.";
  }
  if (e.status === 404) {
    return "El contacto o la dirección ya no existen. Cierra y vuelve a abrir la ficha.";
  }
  // 422 y el resto de 4xx: el servidor manda el detalle (invalid_params,
  // invalid_address, calle vacía…). Si viniera vacío, un genérico.
  return e.message?.trim() || "No se pudo guardar la dirección.";
}
