import { apiError, parseBody, withAuth } from "@/lib/api";
import {
  claveDeDevolucionSchema,
  pedidoDeDevolucionSchema,
  puedeRegistrarDevolucion,
  registrarDevolucionSchema,
} from "@/lib/devoluciones";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { registrarDevolucion } from "@/server/orders/devoluciones";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!puedeRegistrarDevolucion(session.role)) {
    return apiError(403, "forbidden", "Solo dueño o administrador puede registrar devoluciones.");
  }
  const ruta = pedidoDeDevolucionSchema.safeParse(await context.params);
  if (!ruta.success) return apiError(422, "invalid_path", "Identificador de pedido inválido.");
  const parsed = await parseBody(request, registrarDevolucionSchema);
  if (!parsed.ok) return parsed.response;
  const clave = claveDeDevolucionSchema.optional().safeParse(request.headers.get("Idempotency-Key") ?? undefined);
  if (!clave.success || (clave.data && parsed.data.idempotencyKey && clave.data !== parsed.data.idempotencyKey)) {
    return apiError(422, "clave_invalida", "Usa una clave de idempotencia válida y sin discrepancias.");
  }
  const idempotencyKey = clave.data ?? parsed.data.idempotencyKey;
  const result = await registrarDevolucion({
    organizationId: session.organizationId,
    orderId: ruta.data.id,
    actorUserId: session.userId,
    role: session.role,
    amountMinor: parsed.data.amountMinor,
    method: parsed.data.method,
    reason: parsed.data.reason,
    reference: parsed.data.reference,
    paidAt: parsed.data.paidAt,
    idempotencyKey,
  });
  if (!result.ok) {
    switch (result.reason) {
      case "forbidden": return apiError(403, result.reason, "Solo dueño o administrador puede registrar devoluciones.");
      case "not_found": return apiError(404, result.reason, "Pedido no encontrado.");
      case "estado_sin_devolucion":
        return apiError(409, result.reason, "Este pedido no admite devoluciones: solo los pedidos cancelados con abonos activos.");
      case "devuelto": return apiError(409, result.reason, "Este pedido ya no tiene importe por devolver.");
      case "supera_por_devolver": return apiError(409, result.reason, "El importe supera lo que queda por devolver.");
      case "importe_invalido": return apiError(422, "invalid_body", "El importe de la devolución no es válido.");
      case "clave_reutilizada":
        return apiError(409, result.reason, "Esa clave de idempotencia ya se usó con otros datos de devolución.");
      case "fecha_invalida":
        return apiError(422, result.reason, "La fecha de la devolución no puede ser anterior a la creación del pedido.");
    }
  }
  const detalle = await detalleDePedido(session.organizationId, ruta.data.id, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  if (!detalle) return apiError(404, "not_found", "Pedido no encontrado.");
  return Response.json({ refund: result.refund, detalle }, { status: result.created ? 201 : 200 });
});
