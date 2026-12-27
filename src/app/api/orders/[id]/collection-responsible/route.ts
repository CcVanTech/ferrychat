import { apiError, parseBody, withAuth } from "@/lib/api";
import { pedidoDeCobroSchema } from "@/lib/cobro";
import { responsableCobroSchema } from "@/lib/modalidades-cobro";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { fijarResponsableCobro } from "@/server/orders/modalidades-cobro";

export const dynamic = "force-dynamic";

/** 111 — Fija o quita el responsable interno del aviso de crédito de un pedido. */
export const PATCH = withAuth(async (
  session,
  request: Request,
  context: { params: Promise<{ id: string }> },
) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const ruta = pedidoDeCobroSchema.safeParse(await context.params);
  if (!ruta.success) return apiError(422, "invalid_path", "Identificador de pedido inválido.");
  const parsed = await parseBody(request, responsableCobroSchema);
  if (!parsed.ok) return parsed.response;
  const result = await fijarResponsableCobro({
    organizationId: session.organizationId,
    orderId: ruta.data.id,
    actorUserId: session.userId,
    responsableMiembroId: parsed.data.responsableMiembroId,
  });
  if (!result.ok) {
    if (result.reason === "not_found") return apiError(404, "not_found", "Pedido no encontrado.");
    return apiError(422, "miembro_invalido", "El responsable debe pertenecer a la organización.");
  }
  const detalle = await detalleDePedido(session.organizationId, result.orderId, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  return Response.json({
    orderId: result.orderId,
    changed: result.changed,
    responsableMiembroId: result.responsableMiembroId,
    ...(detalle ? { detalle } : {}),
  });
});
