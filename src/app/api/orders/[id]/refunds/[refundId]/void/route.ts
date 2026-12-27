import { apiError, parseBody, withAuth } from "@/lib/api";
import {
  anularDevolucionSchema,
  claveDeDevolucionSchema,
  devolucionDePedidoSchema,
  puedeAnularDevolucion,
} from "@/lib/devoluciones";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { anularDevolucion } from "@/server/orders/devoluciones";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

type Context = { params: Promise<{ id: string; refundId: string }> };
export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!puedeAnularDevolucion(session.role)) {
    return apiError(403, "forbidden", "Solo dueño o administrador puede anular devoluciones.");
  }
  const ruta = devolucionDePedidoSchema.safeParse(await context.params);
  if (!ruta.success) return apiError(422, "invalid_path", "Identificador de pedido o devolución inválido.");
  const parsed = await parseBody(request, anularDevolucionSchema);
  if (!parsed.ok) return parsed.response;
  const clave = claveDeDevolucionSchema.optional().safeParse(request.headers.get("Idempotency-Key") ?? undefined);
  if (!clave.success || (clave.data && parsed.data.idempotencyKey && clave.data !== parsed.data.idempotencyKey)) {
    return apiError(422, "clave_invalida", "Usa una clave de idempotencia válida y sin discrepancias.");
  }
  const idempotencyKey = clave.data ?? parsed.data.idempotencyKey;
  const result = await anularDevolucion({
    organizationId: session.organizationId,
    orderId: ruta.data.id,
    refundId: ruta.data.refundId,
    actorUserId: session.userId,
    role: session.role,
    reason: parsed.data.reason,
    idempotencyKey,
  });
  if (!result.ok) {
    switch (result.reason) {
      case "forbidden": return apiError(403, result.reason, "Solo dueño o administrador puede anular devoluciones.");
      case "not_found": return apiError(404, result.reason, "Devolución no encontrada.");
      case "devolucion_anulada": return apiError(409, result.reason, "Esta devolución ya fue anulada.");
      case "clave_reutilizada":
        return apiError(409, result.reason, "Esa clave de idempotencia ya se usó con otro motivo o devolución.");
    }
  }
  const detalle = await detalleDePedido(session.organizationId, ruta.data.id, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  if (!detalle) return apiError(404, "not_found", "Pedido no encontrado.");
  return Response.json({ refund: result.refund, detalle, created: result.created });
});
