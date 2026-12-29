import { apiError, parseBody, withAuth } from "@/lib/api";
import { pedidoDeCobroSchema } from "@/lib/cobro";
import { seguimientoCobroSchema } from "@/lib/seguimiento-cobro";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { fijarSeguimientoCobro } from "@/server/orders/seguimiento-cobro";

export const dynamic = "force-dynamic";

/**
 * 095 — Fija, cambia o quita la fecha de seguimiento interno de cobro de un
 * pedido elegible con saldo. Cualquier miembro de la organización que ya puede
 * editar pedidos; sin roles nuevos. Devuelve el detalle ya actualizado.
 */
export const PATCH = withAuth(async (
  session,
  request: Request,
  context: { params: Promise<{ id: string }> }
) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const ruta = pedidoDeCobroSchema.safeParse(await context.params);
  if (!ruta.success) return apiError(422, "invalid_path", "Identificador de pedido inválido.");
  const parsed = await parseBody(request, seguimientoCobroSchema);
  if (!parsed.ok) return parsed.response;
  const result = await fijarSeguimientoCobro({
    organizationId: session.organizationId,
    orderId: ruta.data.id,
    paymentFollowUpDate: parsed.data.paymentFollowUpDate,
    note: parsed.data.note,
  });
  if (!result.ok) {
    switch (result.reason) {
      case "not_found":
        return apiError(404, "not_found", "Pedido no encontrado.");
      case "no_elegible":
        return apiError(409, "no_elegible", "Solo se puede programar el seguimiento de cobro en pedidos con saldo pendiente.");
      case "fecha_invalida":
        return apiError(422, "invalid_body", "Fecha inválida (usa AAAA-MM-DD).");
    }
  }
  const detalle = await detalleDePedido(session.organizationId, ruta.data.id, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  return Response.json({
    orderId: result.orderId,
    changed: result.changed,
    paymentFollowUpDate: result.paymentFollowUpDate,
    paymentFollowUpNote: result.paymentFollowUpNote,
    ...(detalle ? { detalle } : {}),
  });
});
