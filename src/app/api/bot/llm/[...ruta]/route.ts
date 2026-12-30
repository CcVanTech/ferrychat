import { apiError } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg, requireBotModule } from "@/server/bot/auth";
import { pensarPorElCerebro } from "@/server/bot/llm-proxy";

export const dynamic = "force-dynamic";
// Un modelo puede tardar en contestar: el default cortaría un turno sano.
export const maxDuration = 300;

/**
 * 036 — `POST /api/bot/llm/{ruta}`: el CRM piensa por el cerebro con la llave
 * de Ajustes → IA. Compatible con OpenAI: el SDK añade `chat/completions` a
 * su `base_url` (`{CRM}/api/bot/llm`), y por eso la ruta es comodín.
 *
 * Autentica como el resto de `/api/bot/*`, con `BOT_API_KEY`, que aquí llega
 * también como `Authorization: Bearer` (lo que manda el SDK). La respuesta del
 * proveedor pasa tal cual, con su código: el cliente del cerebro ya sabe leer
 * los errores de un proveedor compatible con OpenAI. La excepción (contrato
 * 3.0.0): una redirección no se sigue ni se reenvía, es 502. Ver
 * `src/server/bot/llm-proxy.ts`.
 */
export async function POST(req: Request, { params }: { params: Promise<{ ruta: string[] }> }) {
  const moduleDenied = await requireBotModule();
  if (moduleDenied) return moduleDenied;
  const denied = requireBotKey(req);
  if (denied) return denied;

  const organizationId = await resolveInstanceOrg();
  if (!organizationId) {
    return apiError(409, "no_org", "La instancia aún no tiene organización");
  }

  const { ruta } = await params;
  const r = await pensarPorElCerebro({
    organizationId,
    ruta: ruta.map(encodeURIComponent).join("/"),
    cuerpoCrudo: await req.text(),
    contentType: req.headers.get("content-type"),
  });
  if (!r.ok) return apiError(r.status, r.code, r.message);
  // Un 204 o 304 del proveedor no admite cuerpo, ni vacío.
  const sinCuerpo = r.status === 204 || r.status === 205 || r.status === 304;
  return new Response(sinCuerpo ? null : r.cuerpo, { status: r.status, headers: { "Content-Type": r.contentType } });
}
