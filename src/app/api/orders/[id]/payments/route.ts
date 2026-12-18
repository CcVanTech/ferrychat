import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { MENSAJE_RECHAZO_ABONO, METODOS_COBRO } from "@/lib/cobro";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";
import { registrarAbono } from "@/server/orders/pagos";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const abonoSchema = z.strictObject({
  amountMinor: z.number().int().positive().max(100_000_000_00),
  method: z.enum(METODOS_COBRO),
  reference: z.string().trim().max(120).optional(),
});

/** Registra un abono del pedido. Responde con el detalle ya actualizado. */
export const POST = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, abonoSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const result = await registrarAbono({
    organizationId: session.organizationId,
    orderId: id,
    actorUserId: session.userId,
    amountMinor: parsed.data.amountMinor,
    method: parsed.data.method,
    reference: parsed.data.reference || null,
  });
  if (!result.ok) {
    if (result.reason === "not_found") return apiError(404, "not_found", "Pedido no encontrado");
    return apiError(409, result.reason, MENSAJE_RECHAZO_ABONO[result.reason]);
  }
  const detalle = await detalleDePedido(session.organizationId, result.orderId);
  return Response.json({ orderId: result.orderId, ...(detalle ? { detalle } : {}) }, { status: 201 });
});
