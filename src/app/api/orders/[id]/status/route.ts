import { withAuth, apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { cancelOrder, pasarABorrador, transitionOrder } from "@/server/orders/service";
import { MENSAJE_ABONOS_ACTIVOS } from "@/lib/cobro";
import { MENSAJE_ENVIO_EN_CAMINO } from "@/lib/envios";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
const statusSchema = z.union([
  z.strictObject({
    status: z.literal("borrador"),
    // La acción explícita no se convierte en «Reabrir» si alguien cancela antes.
    desde: z.enum(["confirmado", "cancelado"]).optional(),
  }),
  z.strictObject({ status: z.enum(["preparando", "entregado", "cancelado"]) }),
]);

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, statusSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const base = { organizationId: session.organizationId, orderId: id, actorUserId: session.userId };
  const { status: to } = parsed.data;
  const result = to === "cancelado" ? await cancelOrder(base)
    : to === "borrador" ? await pasarABorrador({ ...base, desde: parsed.data.desde })
      : await transitionOrder({ ...base, to });
  // PROVISIONAL PROV-01
  if (!result.ok && result.reason === "abonos_activos") {
    return apiError(409, result.reason, MENSAJE_ABONOS_ACTIVOS);
  }
  if (!result.ok && result.reason === "envio_en_camino") {
    return apiError(409, result.reason, MENSAJE_ENVIO_EN_CAMINO);
  }
  if (!result.ok) return apiError(result.reason === "not_found" ? 404 : 409, result.reason, "Transición de pedido inválida");
  // Aditivo: el detalle ya actualizado, para que la UI refresque sin otra petición.
  const detalle = await detalleDePedido(session.organizationId, result.orderId, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  return Response.json({
    orderId: result.orderId, changed: result.changed, abonadoAlCancelarMinor: result.abonadoAlCancelarMinor,
    ...(detalle ? { detalle } : {}),
  });
});
