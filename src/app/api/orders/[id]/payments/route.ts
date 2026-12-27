import { apiError, parseBody, withAuth } from "@/lib/api";
import { claveDeAbonoSchema, pedidoDeCobroSchema, registrarAbonoSchema } from "@/lib/cobro";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { registrarAbono } from "@/server/orders/pagos";

export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, request: Request, context: { params: Promise<{ id: string }> }) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const ruta = pedidoDeCobroSchema.safeParse(await context.params);
  if (!ruta.success) return apiError(422, "invalid_path", "Identificador de pedido inválido.");
  const parsed = await parseBody(request, registrarAbonoSchema);
  if (!parsed.ok) return parsed.response;
  const clave = claveDeAbonoSchema.optional().safeParse(request.headers.get("Idempotency-Key") ?? undefined);
  if (!clave.success || (clave.data && parsed.data.idempotencyKey && clave.data !== parsed.data.idempotencyKey)) {
    return apiError(422, "clave_invalida", "Usa una clave de idempotencia válida y sin discrepancias.");
  }
  const { id } = ruta.data;
  const result = await registrarAbono({
    ...parsed.data, idempotencyKey: clave.data ?? parsed.data.idempotencyKey,
    organizationId: session.organizationId, actorUserId: session.userId, orderId: id,
  });
  if (!result.ok) {
    switch (result.reason) {
      case "not_found": return apiError(404, result.reason, "Pedido no encontrado.");
      case "estado_sin_cobro": return apiError(409, result.reason, "No se admiten abonos en pedidos borrador o cancelados.");
      case "metodo_inactivo": return apiError(422, result.reason, "La forma de pago no está activa.");
      case "supera_saldo": return apiError(409, result.reason, "El importe supera el saldo pendiente.");
      case "clave_reutilizada": return apiError(409, result.reason, "Esa clave de idempotencia ya se usó con otro importe, forma de pago o referencia.");
      case "fecha_invalida": return apiError(422, result.reason, "La fecha del abono no puede ser anterior a la creación del pedido.");
    }
  }
  const detalle = await detalleDePedido(session.organizationId, id, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  return Response.json({ payment: result.payment, detalle }, { status: result.created ? 201 : 200 });
});
