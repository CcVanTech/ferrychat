import { withAuth, apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";
import { cancelOrder, reopenOrder, transitionOrder } from "@/server/orders/service";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
/** `borrador` solo es válido desde cancelado («Reabrir como borrador»). */
const statusSchema = z.object({ status: z.enum(["borrador", "preparando", "entregado", "cancelado"]) }).strict();

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, statusSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const base = { organizationId: session.organizationId, orderId: id, actorUserId: session.userId };
  const to = parsed.data.status;
  const result = to === "cancelado" ? await cancelOrder(base)
    : to === "borrador" ? await reopenOrder(base)
      : await transitionOrder({ ...base, to });
  if (!result.ok) return apiError(result.reason === "not_found" ? 404 : 409, result.reason, "Transición de pedido inválida");
  // Aditivo: el detalle ya actualizado, para que la UI refresque sin otra petición.
  const detalle = await detalleDePedido(session.organizationId, result.orderId);
  return Response.json({ orderId: result.orderId, changed: result.changed, ...(detalle ? { detalle } : {}) });
});
