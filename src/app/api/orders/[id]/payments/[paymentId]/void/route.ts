import { apiError, parseBody, withAuth } from "@/lib/api";
import { anularAbonoSchema, puedeAnularAbono } from "@/lib/cobro";
import { detalleDePedido } from "@/server/orders/detalle";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { anularAbono } from "@/server/orders/pagos";

export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, request: Request, context: { params: Promise<{ id: string; paymentId: string }> }) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  // PROVISIONAL PROV-02
  if (!puedeAnularAbono(session.role)) return apiError(403, "forbidden", "Solo el dueño o un administrador puede anular abonos.");
  const parsed = await parseBody(request, anularAbonoSchema);
  if (!parsed.ok) return parsed.response;
  const { id, paymentId } = await context.params;
  const result = await anularAbono({
    organizationId: session.organizationId, actorUserId: session.userId, role: session.role,
    orderId: id, paymentId, reason: parsed.data.reason,
  });
  if (!result.ok) {
    switch (result.reason) {
      case "forbidden": return apiError(403, result.reason, "No puedes anular abonos.");
      case "not_found": return apiError(404, result.reason, "Abono no encontrado.");
      case "abono_anulado": return apiError(409, result.reason, "Este abono ya fue anulado.");
    }
  }
  const detalle = await detalleDePedido(session.organizationId, id, session.role);
  return Response.json({ payment: result.payment, detalle });
});
