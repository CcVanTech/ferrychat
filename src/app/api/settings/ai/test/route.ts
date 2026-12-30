import { apiError, parseBody, withAuth } from "@/lib/api";
import { bloqueoModuloAgente } from "@/server/agent/http";
import { probeProvider } from "@/lib/ai/probe";
import { apiRoot } from "@/lib/ai/presets";
import { AiCredentialError, getAiCredentialPublic, marcarActiva } from "@/server/ai/credentials";
import {
  aiProbeSchema,
  baseUrlEfectiva,
  llaveParaProbar,
  vistaAjustesIa,
} from "@/server/ai/settings";

export const dynamic = "force-dynamic";

/**
 * «Probar conexión»: una llamada mínima al proveedor con lo escrito en el
 * formulario, SIN guardar nada. Sin llave en el body se prueba la guardada;
 * si el proveedor la acepta y estaba pausada, vuelve a `active` — el camino
 * de «recargué saldo» sin pegar la misma llave otra vez.
 */
export const POST = withAuth(async (session, req: Request) => {
  const bloqueo = await bloqueoModuloAgente(session.organizationId);
  if (bloqueo) return bloqueo;
  const body = await parseBody(req, aiProbeSchema);
  if (!body.ok) return body.response;

  const baseUrl = baseUrlEfectiva(body.data.provider, body.data.baseUrl);
  let llave: Awaited<ReturnType<typeof llaveParaProbar>>;
  try {
    llave = await llaveParaProbar(session.organizationId, body.data.token, { provider: body.data.provider, baseUrl });
  } catch (err) {
    if (err instanceof AiCredentialError) return apiError(422, err.code, err.message);
    throw err;
  }
  if (!llave) {
    return apiError(
      422,
      "sin_token",
      "Pega la llave del proveedor para probar la conexión"
    );
  }

  const result = await probeProvider({
    baseUrl: llave.baseUrl,
    model: body.data.model,
    token: llave.token,
  });
  if (!result.ok) {
    const status =
      result.code === "unreachable" ||
      result.code === "timeout" ||
      result.code === "provider_error"
        ? 503
        : 422;
    return apiError(status, result.code, result.message);
  }

  let reactivada = false;
  if (llave.guardada) {
    const cred = await getAiCredentialPublic(session.organizationId);
    // Solo cuenta si se probó CONTRA EL MISMO proveedor que está guardado:
    // que otra base URL acepte la llave no dice nada de la pausada.
    if (
      cred &&
      cred.status !== "active" &&
      apiRoot(cred.baseUrl) === apiRoot(llave.baseUrl)
    ) {
      await marcarActiva(session.organizationId);
      reactivada = true;
    }
  }

  return Response.json({
    ok: true,
    latencyMs: result.latencyMs,
    reactivada,
    vista: reactivada ? await vistaAjustesIa(session.organizationId) : null,
  });
});
