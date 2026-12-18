import { sesionPuede } from "@/server/business";
import { MENSAJE_SIN_PERMISO } from "@/lib/permisos";
import { withAuth, apiError } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";
import { anularAbono } from "@/server/orders/pagos";

type Context = { params: Promise<{ id: string; paymentId: string }> };
export const dynamic = "force-dynamic";

/** Anula un abono (queda en el historial). Responde con el detalle ya actualizado. */
export const DELETE = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!(await sesionPuede(session, "anularAbonos"))) return apiError(403, "forbidden", MENSAJE_SIN_PERMISO);
  const { id, paymentId } = await context.params;
  const result = await anularAbono({
    organizationId: session.organizationId,
    orderId: id,
    paymentId,
    actorUserId: session.userId,
  });
  if (!result.ok) return apiError(404, "not_found", "Abono no encontrado");
  const detalle = await detalleDePedido(session.organizationId, result.orderId);
  return Response.json({ orderId: result.orderId, ...(detalle ? { detalle } : {}) });
});
