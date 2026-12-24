import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { crearPromo, listarPromos } from "@/server/promos";
import { crearPromoSchema } from "@/server/promos-http";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  return Response.json({ promos: await listarPromos(session.organizationId) });
});

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!permite(session, "promociones.gestionar", canConfigure(session.role))) {
    return apiError(403, "forbidden", "No tienes permiso para administrar promociones");
  }
  const parsed = await parseBody(request, crearPromoSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await crearPromo(session.organizationId, session.userId, parsed.data);
  if (!resultado.ok) return apiError(resultado.status, resultado.code, resultado.message);
  return Response.json({ promo: resultado.promo }, { status: 201 });
});
