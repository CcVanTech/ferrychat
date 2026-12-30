import { withAuth } from "@/lib/api";
import { apiV1DisabledResponse, apiV1Enabled } from "@/server/api-v1/flag";
import { listarApps } from "@/server/oauth/servidor";

export const dynamic = "force-dynamic";

/**
 * 143 — Las apps que conectó QUIEN PREGUNTA, para cualquier persona del equipo:
 * quien puede autorizar una app puede verla y desconectarla. No da acceso a las
 * llaves ni a las conexiones de nadie más.
 */
export const GET = withAuth(async (session) => {
  if (!apiV1Enabled()) return apiV1DisabledResponse();
  return Response.json({ apps: await listarApps(session.organizationId, session.userId) });
});
