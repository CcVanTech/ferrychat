import { apiError, parseBody, withAuth } from "@/lib/api";
import { abonoDePedidoSchema, anularAbonoSchema } from "@/lib/cobro";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { anularAbono } from "@/server/orders/pagos";

export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, request: Request, context: { params: Promise<{ id: string; paymentId: string }> }) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  // PROVISIONAL PROV-02
  if (!puedeAnularAbonos(session, session.role)) return apiError(403, "forbidden", "No puedes anular abonos.");
  const ruta = abonoDePedidoSchema.safeParse(await context.params);
  if (!ruta.success) return apiError(422, "invalid_path", "Identificador de pedido o abono inválido.");
  const parsed = await parseBody(request, anularAbonoSchema);
  if (!parsed.ok) return parsed.response;
  const { id, paymentId } = ruta.data;
  const result = await anularAbono({
    organizationId: session.organizationId, actorUserId: session.userId, role: session.role, autorizado: true,
    orderId: id, paymentId, reason: parsed.data.reason,
  });
  if (!result.ok) {
    switch (result.reason) {
      case "forbidden": return apiError(403, result.reason, "No puedes anular abonos.");
      case "not_found": return apiError(404, result.reason, "Abono no encontrado.");
      case "abono_anulado": return apiError(409, result.reason, "Este abono ya fue anulado.");
      case "devolucion_activa": return apiError(409, result.reason, "No se puede anular el abono: hay devoluciones activas que quedarían por encima de lo abonado.");
    }
  }
  const detalle = await detalleDePedido(session.organizationId, id, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  return Response.json({ payment: result.payment, detalle });
});
