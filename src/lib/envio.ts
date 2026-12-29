/** Lo que se le dice a la persona cuando no hay forma de saber si el envío llegó. */
export const AVISO_INCIERTO = "No sabemos si llegó: revisa antes de reenviar";
/** En duda y ya anotado en el hilo: el compositor no devuelve el texto a la caja. */
export const MENSAJE_EN_EL_HILO = `${AVISO_INCIERTO}. Quedó anotado en la conversación.`;

/**
 * La clave de un envío: la misma mientras no se sepa qué pasó con ese mismo
 * contenido, para que repetirlo no llegue dos veces. Sobrevive a una recarga.
 */
export function claveDeEnvio(firma: string): string {
  const k = `envio:${firma}`;
  const guardada = almacen()?.getItem(k) ?? memoria.get(k);
  if (guardada) return guardada;
  // `randomUUID` no existe fuera de HTTPS o localhost.
  const nueva = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  memoria.set(k, nueva);
  try {
    almacen()?.setItem(k, nueva);
  } catch {
    // Sin sitio en el almacén: queda la de memoria.
  }
  return nueva;
}

/**
 * Se llama solo cuando el resultado ya se sabe: salió, o quedó en duda y
 * anotado en el hilo. Tras cualquier fallo se conserva: si fue confirmado, el
 * servidor ya la liberó; si no, evita el duplicado.
 */
export function cerrarClave(firma: string): void {
  memoria.delete(`envio:${firma}`);
  almacen()?.removeItem(`envio:${firma}`);
}

/** En duda y sin anotar en el hilo: se ofrece «Enviar de todos modos». */
export const MENSAJE_SIN_ANOTAR = `${AVISO_INCIERTO}. No quedó anotado en la conversación.`;

let sinAnotar: string | null = null;
export function recordarSinAnotar(firma: string): void {
  sinAnotar = firma;
}
/** La persona decide enviar otra vez: la próxima llevará una clave nueva. */
export function liberarSinAnotar(): void {
  if (sinAnotar) cerrarClave(sinAnotar);
  sinAnotar = null;
}

const memoria = new Map<string, string>();
function almacen(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}
