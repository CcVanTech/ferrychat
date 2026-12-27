import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { permite } from "@/server/permisos/politica";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { aplicarCodigoEnBorrador } from "@/server/orders/promo";

type Contexto = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const cuerpoSchema = z.strictObject({
  /** `null` quita el código; cualquier texto se normaliza y valida. */
  code: z.string().trim().max(60).nullable(),
});

export const PUT = withAuth(async (session, request: Request, contexto: Contexto) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!permite(session, "promociones.aplicar", true)) {
    return apiError(403, "forbidden", "No tienes permiso para aplicar promociones");
  }
  const parsed = await parseBody(request, cuerpoSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await contexto.params;
  const resultado = await aplicarCodigoEnBorrador({
    organizationId: session.organizationId,
    orderId: id,
    code: parsed.data.code,
  });
  if (!resultado.ok) {
    switch (resultado.reason) {
      case "not_found":
        return apiError(404, "not_found", "Pedido no encontrado");
      case "pedido_no_borrador":
        return apiError(409, "pedido_no_borrador", "Solo un pedido en borrador admite aplicar o quitar un código");
      case "promo_invalida":
        return apiError(422, "promo_invalida", resultado.message, { motivo: resultado.motivo });
    }
  }
  const detalle = await detalleDePedido(session.organizationId, id, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  if (!detalle) return apiError(404, "not_found", "Pedido no encontrado");
  return Response.json(detalle);
});
