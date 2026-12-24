/**
 * ¿Vale la pena repetir lo que falló? Sí cuando el problema es del momento y no
 * de los datos: conexión (08), serialización y bloqueos cruzados (40001,
 * 40P01, 55P03), recursos (53) e intervención del operador o del servidor (57),
 * más la conexión perdida que reporta el driver sin llegar a Postgres.
 */
const SQLSTATE_TRANSITORIO = /^(08|53|57)[0-9A-Z]{3}$|^(40001|40P01|55P03)$/;

const DRIVER_TRANSITORIO = new Set([
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "CONNECT_TIMEOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "EPIPE",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
]);

/** El código de Postgres o del driver; Drizzle lo deja en `cause`. */
export function codigoDeError(err: unknown): string | null {
  let actual = err;
  for (let i = 0; i < 5 && actual && typeof actual === "object"; i++) {
    const { code, cause } = actual as { code?: unknown; cause?: unknown };
    if (typeof code === "string") return code;
    actual = cause;
  }
  return null;
}

export function esErrorTransitorio(err: unknown): boolean {
  const codigo = codigoDeError(err);
  return codigo !== null && (SQLSTATE_TRANSITORIO.test(codigo) || DRIVER_TRANSITORIO.has(codigo));
}
