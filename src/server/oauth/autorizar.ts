import { challengeValido, parsearScopes, recursoValido, redirectCoincide, urlDeRegreso, type OAuthScope } from "./nucleo";
import type { NegocioOAuth } from "./puerta";
import { DocumentoClienteInvalido, esClienteUrl } from "./cliente-por-url";
import { clienteDe, clienteDesdeUrl } from "./servidor";

/**
 * Valida una petición de `/oauth/authorize` (la página y su POST comparten
 * esto). Mientras no se sepa que el cliente y su redirect_uri son buenos, el
 * error se ENSEÑA y no se redirige: redirigir a un URI sin validar convierte
 * la pantalla en un redireccionador abierto (RFC 6749 §4.1.2.1).
 */
export type PeticionAutorizar = {
  client: { id: string; name: string };
  redirectUri: string;
  state?: string;
  codeChallenge: string;
  scopes: OAuthScope[];
  resource?: string;
};

export type ResultadoValidar =
  | { ok: true; peticion: PeticionAutorizar }
  | { ok: false; mostrar: string }
  | { ok: false; redirigir: string };

/**
 * RFC 6749 §3.1: un parámetro no se repite. Elegir uno (o darlo por omitido)
 * permitiría que un `scope` repetido acabara ofreciendo todo. `resource` sí
 * puede repetirse (RFC 8707) y se valida cada valor.
 */
const UNICOS = ["response_type", "client_id", "redirect_uri", "state", "scope", "code_challenge", "code_challenge_method"];

export async function validarAutorizacion(
  negocio: NegocioOAuth,
  p: { get(nombre: string): unknown; getAll(nombre: string): unknown[] }
): Promise<ResultadoValidar> {
  const texto = (nombre: string) => {
    const v = p.get(nombre);
    return typeof v === "string" ? v : null;
  };
  // Se miran TODOS los campos antes de decidir: el primero malo no puede tapar
  // que la app o el regreso también lo están.
  const repetidos = UNICOS.filter((nombre) => p.getAll(nombre).length > 1);
  // Un formulario multipart puede mandar un archivo: está PRESENTE y no es
  // texto. Tratarlo como ausente convertiría un `scope` así en «todo».
  const noTextuales = [...UNICOS, "resource"].filter((nombre) => p.getAll(nombre).some((v) => typeof v !== "string"));
  // Con la app o el regreso repetidos o ilegibles no se sabe a quién devolver el error.
  const sinDestino = ["client_id", "redirect_uri"].find((n) => repetidos.includes(n) || noTextuales.includes(n));
  if (sinDestino) {
    return { ok: false, mostrar: `La petición trae mal «${sinDestino}». Vuelve a conectar desde la app.` };
  }
  const [repetido] = repetidos;
  const [noTextual] = noTextuales;
  const clientId = texto("client_id");
  const redirectUri = texto("redirect_uri");
  let client: Awaited<ReturnType<typeof clienteDe>>;
  if (esClienteUrl(clientId)) {
    // Client ID Metadata Document: la app se presenta con la URL de su documento.
    try {
      client = await clienteDesdeUrl(negocio.id, clientId);
    } catch (err) {
      const motivo = err instanceof DocumentoClienteInvalido ? err.message : "No se pudo leer el documento de la app";
      return { ok: false, mostrar: `${motivo}. Vuelve a conectar desde la app.` };
    }
  } else {
    client = await clienteDe(negocio.id, clientId);
  }
  if (!client) {
    return { ok: false, mostrar: "Esta app no está registrada en este negocio. Vuelve a conectar desde la app." };
  }
  if (!redirectUri || !redirectCoincide(client.redirectUris, redirectUri)) {
    return { ok: false, mostrar: "La dirección de regreso no coincide con la que registró la app." };
  }
  const state = texto("state") ?? undefined;
  const volver = (error: string, descripcion: string) => ({
    ok: false as const,
    redirigir: urlDeRegreso(redirectUri, { error, error_description: descripcion, state, iss: negocio.origen }),
  });
  if (repetido) return volver("invalid_request", `El parámetro ${repetido} va repetido`);
  if (noTextual) return volver("invalid_request", `El parámetro ${noTextual} no es texto`);
  if (texto("response_type") !== "code") return volver("unsupported_response_type", "Solo response_type=code");
  const challenge = texto("code_challenge");
  if (!challengeValido(challenge) || texto("code_challenge_method") !== "S256") {
    return volver("invalid_request", "PKCE obligatorio: code_challenge con code_challenge_method=S256");
  }
  const recursos = p.getAll("resource") as string[];
  if (recursos.some((r) => !recursoValido(negocio.origen, r))) {
    return volver("invalid_target", "resource no es el MCP de este negocio");
  }
  const resource = recursos[0];
  const scopes = parsearScopes(texto("scope"));
  if (!scopes.length) return volver("invalid_scope", "Ninguno de los permisos pedidos existe o se puede conceder por OAuth");
  return {
    ok: true,
    peticion: {
      client: { id: client.id, name: client.name },
      redirectUri,
      state,
      codeChallenge: challenge,
      scopes,
      resource,
    },
  };
}

/** Lo que se le enseña a la persona para que sepa adónde vuelve: el host, no el nombre que dice la app. */
export function destinoVisible(redirectUri: string): string {
  try {
    const u = new URL(redirectUri);
    return u.host || `${u.protocol}//`;
  } catch {
    return redirectUri;
  }
}
