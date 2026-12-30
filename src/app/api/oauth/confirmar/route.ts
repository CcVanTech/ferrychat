import { log } from "@/lib/log-seguro";
import { requireSession } from "@/lib/auth/session";
import { decidir } from "@/server/mcp/confirmacion";
import { mismoOrigen, negocioOAuth, noExiste } from "@/server/oauth/puerta";

export const dynamic = "force-dynamic";

/**
 * 137 — El botón de la pantalla de confirmación. Como el consentimiento del
 * OAuth: sesión de la instancia y mismo origen. Una llave o un token del MCP no
 * abren esta puerta.
 */
export async function POST(req: Request) {
  const negocio = await negocioOAuth();
  if (!negocio) return noExiste();
  if (!mismoOrigen(req)) return new Response("La solicitud debe proceder de este CRM", { status: 403 });

  let session;
  try {
    session = await requireSession();
  } catch {
    return new Response("Inicia sesión en este CRM para confirmar", { status: 401 });
  }
  if (session.organizationId !== negocio.id) return new Response("Tu cuenta no es de este negocio", { status: 403 });

  const form = await req.formData().catch(() => null);
  const id = form?.get("id");
  const decision = form?.get("decision");
  const version = form?.get("version");
  if (typeof id !== "string" || id.length > 64 || (decision !== "aprobar" && decision !== "rechazar")) {
    return new Response("Formulario ilegible", { status: 400 });
  }
  const r = await decidir(
    id, session.organizationId, session.userId, decision === "aprobar",
    typeof version === "string" ? version : undefined,
  );
  if (r.resultado === "sin_acceso") {
    return new Response("La llave, la app o tus permisos ya no permiten esta acción", { status: 403 });
  }
  if (r.resultado === "no_existe") {
    return new Response("La solicitud caducó, ya se resolvió o es de otra cuenta", { status: 404 });
  }
  log.info("mcp", "confirmación", { usuario: session.userId, tipo: r.herramienta, motivo: r.resultado });
  // Sin el resultado en la URL: la pantalla lo lee del servidor.
  return new Response(null, {
    status: 303,
    headers: { Location: `${negocio.origen}/oauth/confirmar/${encodeURIComponent(id)}`, "Cache-Control": "no-store" },
  });
}
