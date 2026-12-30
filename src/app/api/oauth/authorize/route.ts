import { log } from "@/lib/log-seguro";
import { requireSession } from "@/lib/auth/session";
import { alcanceDePersona } from "@/server/api-v1/acceso";
import { validarAutorizacion } from "@/server/oauth/autorizar";
import { normalizar, OPERACIONES_OAUTH, urlDeRegreso } from "@/server/oauth/nucleo";
import { mismoOrigen, negocioOAuth, noExiste } from "@/server/oauth/puerta";
import { operacionesOfrecibles } from "@/server/permisos/ofrecibles";
import { emitirCodigo } from "@/server/oauth/servidor";

export const dynamic = "force-dynamic";

const ver = (url: string) => new Response(null, { status: 303, headers: { Location: url, "Cache-Control": "no-store" } });

/**
 * El botón de la pantalla de consentimiento. Es un formulario normal del CRM:
 * exige la sesión de la instancia y que venga de este mismo origen, y
 * vuelve a validar todo lo que la página ya validó (el formulario se puede
 * fabricar).
 */
export async function POST(req: Request) {
  const negocio = await negocioOAuth();
  if (!negocio) return noExiste();
  if (!mismoOrigen(req)) return new Response("La solicitud debe proceder de este CRM", { status: 403 });

  let session;
  try {
    session = await requireSession();
  } catch {
    return new Response("Inicia sesión en este CRM para autorizar la app", { status: 401 });
  }
  if (session.organizationId !== negocio.id) return new Response("Tu cuenta no es de este negocio", { status: 403 });

  const form = await req.formData().catch(() => null);
  if (!form) return new Response("Formulario ilegible", { status: 400 });
  const campo = (n: string) => {
    const v = form.get(n);
    return typeof v === "string" ? v : null;
  };
  const v = await validarAutorizacion(negocio, form);
  if (!v.ok) return "redirigir" in v ? ver(v.redirigir) : new Response(v.mostrar, { status: 400 });
  const { peticion } = v;

  // Forma de lo propio del consentimiento: una decisión y permisos, todo texto.
  const decisiones = form.getAll("decision");
  const permisos = form.getAll("permiso");
  if (decisiones.length > 1 || [...decisiones, ...permisos].some((x) => typeof x !== "string")) {
    return ver(urlDeRegreso(peticion.redirectUri, {
      error: "invalid_request",
      error_description: "El formulario de consentimiento no es válido",
      state: peticion.state,
      iss: negocio.origen,
    }));
  }

  if (campo("decision") !== "permitir") {
    return ver(urlDeRegreso(peticion.redirectUri, {
      error: "access_denied",
      error_description: "La persona no autorizó la app",
      state: peticion.state,
      iss: negocio.origen,
    }));
  }

  // Lo marcado en la pantalla, sin pasar de lo que la app pidió ni de lo que
  // esta persona puede delegar HOY (143). Nada se añade por su cuenta.
  const marcados = normalizar(permisos as string[]);
  const vivas: readonly string[] = await operacionesOfrecibles(negocio.id, OPERACIONES_OAUTH);
  const elegidos = marcados.filter((s) => vivas.includes(s) && peticion.scopes.includes(s) && alcanceDePersona(session, s));
  if (!elegidos.length) {
    return ver(urlDeRegreso(peticion.redirectUri, {
      error: "access_denied",
      error_description: "Sin permisos que conceder",
      state: peticion.state,
      iss: negocio.origen,
    }));
  }

  const code = await emitirCodigo({
    organizationId: negocio.id,
    clientId: peticion.client.id,
    userId: session.userId,
    scopes: elegidos,
    redirectUri: peticion.redirectUri,
    codeChallenge: peticion.codeChallenge,
  });
  log.info(
    "oauth", "autorización concedida", { usuario: session.userId, cliente: peticion.client.id, permisos: elegidos.join(" ") }
  );
  return ver(urlDeRegreso(peticion.redirectUri, { code, state: peticion.state, iss: negocio.origen }));
}
