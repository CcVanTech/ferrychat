import { apiError, withAuth } from "@/lib/api";
import { actorDe } from "@/server/actividad/constancia";
import { apiV1DisabledResponse, apiV1Enabled } from "@/server/api-v1/flag";
import { revocarGrant } from "@/server/oauth/servidor";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Desconectar una app propia; la de otra persona no existe para esta puerta. */
export const DELETE = withAuth(async (session, _req: Request, ctx: Params) => {
  if (!apiV1Enabled()) return apiV1DisabledResponse();
  const { id } = await ctx.params;
  const ok = await revocarGrant(session.organizationId, id, actorDe(session), session.userId);
  if (!ok) return apiError(404, "not_found", "App no encontrada");
  return Response.json({ revoked: true });
});
