import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { MENSAJE_RECHAZO_PROMO } from "@/lib/promos";
import { detalleDePedido } from "@/server/orders/detalle";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { aplicarCodigo } from "@/server/promos";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const cuerpo = z.strictObject({ code: z.string().trim().min(1).max(30).nullable() });

/** Un código por pedido, solo mientras es borrador; el descuento se calcula al confirmar. */
export const PUT = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const hoy = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const r = await aplicarCodigo(session.organizationId, id, parsed.data.code, hoy);
  if (!r.ok) {
    if (r.motivo === "pedido_no_existe") return apiError(404, "not_found", "Pedido no encontrado");
    if (r.motivo === "pedido_no_borrador") return apiError(409, "no_borrador", "El código solo se cambia en un borrador");
    if (r.motivo === "no_existe") return apiError(404, "codigo_no_existe", "Ese código no existe");
    return apiError(409, r.motivo, MENSAJE_RECHAZO_PROMO[r.motivo]);
  }
  return Response.json({ detalle: await detalleDePedido(session.organizationId, id) });
});
