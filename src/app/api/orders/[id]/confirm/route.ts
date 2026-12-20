import { withAuth, apiError } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";
import { confirmOrder } from "@/server/orders/service";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await context.params;
  const result = await confirmOrder({ organizationId: session.organizationId, orderId: id, actorUserId: session.userId });
  if (!result.ok) {
    const status = result.reason === "not_found" ? 404 : result.reason === "insufficient_stock" ? 409 : 422;
    return apiError(
      status, result.reason, "No se pudo confirmar el pedido",
      result.item ? { items: [result.item] } : undefined
    );
  }
  // Aditivo: el detalle ya actualizado, para que la UI refresque sin otra petición.
  const detalle = await detalleDePedido(session.organizationId, result.orderId, session.role);
  return Response.json({ orderId: result.orderId, changed: result.changed, ...(detalle ? { detalle } : {}) });
});
