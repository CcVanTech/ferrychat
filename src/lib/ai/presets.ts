/**
 * Catálogo del proveedor de IA (Ajustes → IA). Sin imports de servidor: lo
 * leen también los componentes de cliente.
 *
 * Un preset es solo una ayuda para no escribir la `base_url` a mano. Lo que
 * identifica al proveedor en la base es la `base_url`: cualquier API
 * compatible con la de OpenAI sirve (OpenRouter, OpenAI, Groq, un vLLM
 * propio…), que es la única frontera con el LLM que admite la constitución.
 */

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api";

export const AI_PROVIDERS = ["openrouter", "openai_compatible"] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

export const AI_STATUSES = [
  "active",
  "paused_invalid_token",
  "paused_no_credit",
] as const;
export type AiStatus = (typeof AI_STATUSES)[number];

export type AiProviderPreset = {
  id: AiProviderId;
  label: string;
  /** Fija en el preset; `null` = la escribe el dueño. */
  baseUrl: string | null;
  modelPlaceholder: string;
  tokenPlaceholder: string;
};

export const AI_PROVIDER_PRESETS: Record<AiProviderId, AiProviderPreset> = {
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: OPENROUTER_BASE_URL,
    modelPlaceholder: "anthropic/claude-sonnet-4.5",
    tokenPlaceholder: "sk-or-…",
  },
  openai_compatible: {
    id: "openai_compatible",
    label: "Otro compatible con OpenAI",
    baseUrl: null,
    modelPlaceholder: "gpt-4.1-mini",
    tokenPlaceholder: "sk-…",
  },
};

export const AI_STATUS_LABEL: Record<AiStatus, string> = {
  active: "Activo",
  paused_invalid_token: "Pausado: llave rechazada",
  paused_no_credit: "Pausado: sin saldo",
};

/**
 * 142 — El motivo de una pausa sale SOLO del estado: el texto del proveedor
 * puede devolver la URL que se le pidió (con lo que lleve) y no se guarda ni se
 * enseña, tampoco el que quedó guardado antes.
 */
export function motivoDePausa(status: AiStatus): string | null {
  if (status === "paused_invalid_token") return "El proveedor rechazó la llave (401)";
  if (status === "paused_no_credit") return "La cuenta del proveedor no tiene saldo (402)";
  return null;
}

/** A qué preset corresponde una base URL (la del entorno o una guardada). */
export function presetDeBaseUrl(baseUrl: string): AiProviderId {
  return apiRoot(baseUrl) === apiRoot(OPENROUTER_BASE_URL)
    ? "openrouter"
    : "openai_compatible";
}

/**
 * La raíz `/v1` de una API OpenAI-compatible.
 *
 * La convención del repo es la base SIN `/v1` (`https://openrouter.ai/api`),
 * pero media internet publica la suya CON él (`https://api.groq.com/openai/v1`).
 * Se aceptan las dos: si ya termina en `/v1` no se duplica. Con la antigua
 * concatenación a ciegas, pegar la segunda daba `/v1/v1/chat/completions` y
 * un 404 que no explicaba nada.
 */
export function apiRoot(baseUrl: string): string {
  const sinBarra = baseUrl.trim().replace(/\/+$/, "");
  return /\/v1$/i.test(sinBarra) ? sinBarra : `${sinBarra}/v1`;
}

export function chatCompletionsUrl(baseUrl: string): string {
  return `${apiRoot(baseUrl)}/chat/completions`;
}

export function modelsUrl(baseUrl: string): string {
  return `${apiRoot(baseUrl)}/models`;
}

export type DestinoIa = { provider: AiProviderId; baseUrl: string };

/** La dirección tal como la pediría el cliente HTTP (`apiRoot` + URL). */
function direccionCanonica(baseUrl: string): string {
  const raiz = apiRoot(baseUrl);
  try {
    return new URL(raiz).href;
  } catch {
    return raiz;
  }
}

/**
 * 137 — ¿Van a parar al mismo sitio? La llave guardada solo vale para el
 * proveedor y la dirección con los que se pegó. No distinguen: mayúsculas del
 * esquema o del host, puerto por defecto, barras finales ni el `/v1` final.
 */
export function mismoDestinoIa(a: DestinoIa, b: DestinoIa): boolean {
  return a.provider === b.provider && direccionCanonica(a.baseUrl) === direccionCanonica(b.baseUrl);
}

/**
 * 137 — Usuario, contraseña, query y fragmento de una dirección: ahí caben
 * secretos y la llave ya tiene su campo. Se miran por componentes; si no se
 * puede leer como URL, por forma.
 */
function llevaPartesSecretas(baseUrl: string): boolean {
  if (/[?#]/.test(baseUrl)) return true;
  try {
    const u = new URL(baseUrl.trim());
    return u.username !== "" || u.password !== "";
  } catch {
    return /^[^/]*:\/\/[^/]*@/.test(baseUrl.trim());
  }
}

/** El motivo por el que una dirección nueva no se acepta, o `null`. */
export function problemaDeBaseUrl(baseUrl: string): string | null {
  return llevaPartesSecretas(baseUrl)
    ? "La dirección no puede llevar usuario, contraseña, parámetros (?) ni fragmento (#): la llave va en su propio campo"
    : null;
}

/** Lo que se puede enseñar de una dirección guardada antes de esa regla. */
export function baseUrlSinSecretos(baseUrl: string): string {
  if (!llevaPartesSecretas(baseUrl)) return baseUrl;
  try {
    const u = new URL(baseUrl.trim());
    u.username = "";
    u.password = "";
    u.search = "";
    u.hash = "";
    return u.href.replace(/\/+$/, "");
  } catch {
    return baseUrl.trim().replace(/[?#].*$/, "").replace(/(:\/\/)[^/]*@/, "$1");
  }
}

/**
 * 137 — ¿Lo pedido es el destino guardado, tal cual o como se enseña (saneado)?
 * Quien acierta sigue usando la dirección GUARDADA: la llave no cambia de sitio.
 */
export function esElDestinoGuardado(guardado: DestinoIa, pedido: DestinoIa): boolean {
  return mismoDestinoIa(guardado, pedido) ||
    mismoDestinoIa({ provider: guardado.provider, baseUrl: baseUrlSinSecretos(guardado.baseUrl) }, pedido);
}

/** Los últimos 4 del token: lo único que viaja a la UI. */
export function last4(token: string): string {
  return token.slice(-4);
}
