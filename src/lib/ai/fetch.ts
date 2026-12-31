/**
 * 137 — La única forma de pedirle algo al proveedor de IA con su llave: sin
 * seguir redirecciones (la llave iría a una dirección que nadie escribió) y sin
 * credenciales dentro de la URL.
 */

/** Los únicos estados que `fetch` sigue, y solo si traen `Location` (Fetch, «redirect status»). */
const REDIRECCIONES = new Set([301, 302, 303, 307, 308]);

export class DireccionProveedorError extends Error {
  override name = "DireccionProveedorError";
}

export async function fetchProveedor(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const u = URL.canParse(url) ? new URL(url) : null;
  // `fetch` las rechaza con la URL entera en el mensaje: se corta antes.
  if (u && (u.username || u.password)) {
    throw new DireccionProveedorError(
      "La dirección del proveedor lleva usuario o contraseña: vuelve a guardarla sin ellos, con la llave, en Ajustes → IA",
    );
  }
  const res = await fetchImpl(url, { ...init, redirect: "manual" });
  // Otro 3xx (300, 304, o sin `Location`) no lleva la llave a ningún sitio: pasa como respuesta.
  if (REDIRECCIONES.has(res.status) && res.headers.has("location")) {
    await res.body?.cancel().catch(() => {});
    throw new DireccionProveedorError(
      `El proveedor respondió con una redirección (${res.status}), que no se sigue porque la petición lleva la llave: escribe la dirección final en Ajustes → IA`,
    );
  }
  return res;
}
