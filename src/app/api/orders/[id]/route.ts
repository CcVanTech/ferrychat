import { withAuth, apiError, parseBody } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { editOrder } from "@/server/orders/service";
import { patchPedidoSchema } from "@/server/orders/pedido-patch";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await context.params;
  const detalle = await detalleDePedido(session.organizationId, id, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  if (!detalle) return apiError(404, "not_found", "Pedido no encontrado");
  return Response.json(detalle);
});

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await context.params;
  const parsed = await parseBody(request, patchPedidoSchema);
  if (!parsed.ok) return parsed.response;
  const result = await editOrder({
    organizationId: session.organizationId, orderId: id,
    actorUserId: session.userId, patch: parsed.data,
  });
  if (!result.ok) {
    switch (result.reason) {
      case "not_found": return apiError(404, "not_found", "Pedido no encontrado");
      case "invalid_state": return apiError(409, "invalid_state", "El pedido es de solo lectura en este estado");
      case "field_locked": return apiError(409, "field_locked", "Ese campo no se puede editar en este estado");
      case "address_required": return apiError(422, "address_required", "El domicilio exige una dirección");
      case "invalid_address": return apiError(422, "invalid_address", "La dirección elegida no existe para este cliente");
      case "invalid_lines": return apiError(422, "invalid_lines", "Artículos inválidos o repetidos");
    }
  }
  const detalle = await detalleDePedido(session.organizationId, result.orderId, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  if (!detalle) return apiError(404, "not_found", "Pedido no encontrado");
  return Response.json(detalle);
});
