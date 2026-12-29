import { withAuth } from "@/lib/api";
import { fechaDeHoy } from "@/lib/pedidos-entrega";
import { businessTimezone } from "@/server/analytics/period";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { avisosInternosDeCobro } from "@/server/orders/modalidades-cobro";

export const dynamic = "force-dynamic";

/**
 * 111 — Pendientes internos de crédito para la persona de la sesión (derivados
 * de 095 y de la modalidad; sin cola ni SSE). Solo devuelve `{ tipo, pedidoId }`.
 */
export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const zona = await businessTimezone(session.organizationId);
  const hoy = fechaDeHoy(new Date(), zona);
  const alerts = await avisosInternosDeCobro({
    organizationId: session.organizationId, userId: session.userId, hoy,
  });
  return Response.json({ alerts });
});
