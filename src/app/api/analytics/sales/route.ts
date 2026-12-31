import { apiError, withAuth } from "@/lib/api";
import { getBranding } from "@/server/branding";
import { PeriodError, periodFromRequest } from "@/server/analytics/period";
import { salesBlock } from "@/server/analytics/sales";
import { pedidosEnabled } from "@/server/orders/flag";
import { permite } from "@/server/permisos/politica";

export const dynamic = "force-dynamic";

/** 019 — Ventas y embudo del periodo (`?from=AAAA-MM-DD&to=AAAA-MM-DD`). */
export const GET = withAuth(async (session, req: Request) => {
  try {
    const [period, branding] = await Promise.all([
      periodFromRequest(session.organizationId, new URL(req.url)),
      getBranding(session.organizationId),
    ]);
    // #14 — El dinero de pedidos solo viaja con PEDIDOS y si quien mira puede
    // ver pedidos: quien no, recibe `pedidos: null` y ni siquiera se consulta.
    const conPedidos = pedidosEnabled() && permite(session, "pedidos.ver");
    return Response.json(
      await salesBlock(session.organizationId, period, branding.currency, {
        pedidos: conPedidos,
        bandeja: permite(session, "conversaciones.ver"),
      })
    );
  } catch (err) {
    if (err instanceof PeriodError) {
      return apiError(422, "invalid_period", err.message);
    }
    throw err;
  }
});
