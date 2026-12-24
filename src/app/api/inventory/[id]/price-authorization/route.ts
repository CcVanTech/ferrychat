import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { puedeAutorizarBajoCosto } from "@/server/permisos/datos";
import { autorizarPrecioBajoCosto } from "@/server/orders/autorizacion-precio";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const cuerpoSchema = z.object({
  motivo: z.string().trim().min(1, "Escribe el motivo").max(200),
  priceMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  costMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
}).strict();

export const POST = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!puedeAutorizarBajoCosto(session, session.role)) {
    return apiError(403, "forbidden", "No tienes permiso para autorizar ventas por debajo del costo");
  }
  const parsed = await parseBody(request, cuerpoSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const resultado = await autorizarPrecioBajoCosto({
    organizationId: session.organizationId, itemId: id, actorUserId: session.userId,
    reason: parsed.data.motivo, priceMinor: parsed.data.priceMinor, costMinor: parsed.data.costMinor,
  });
  if (!resultado.ok) {
    switch (resultado.reason) {
      case "not_found": return apiError(404, "not_found", "Artículo no encontrado");
      case "condiciones_cambiaron": return apiError(409, "condiciones_cambiaron", "El artículo cambió mientras se autorizaba. Vuelve a revisarlo.");
      case "sin_perdida": return apiError(422, "sin_perdida", "El artículo no necesita autorización en sus condiciones actuales.");
      case "motivo_invalido": return apiError(422, "motivo_invalido", "Escribe un motivo breve para autorizar.");
    }
  }
  return Response.json({ authorization: { id: resultado.id, createdAt: resultado.createdAt, already: resultado.already } }, { status: resultado.already ? 200 : 201 });
});
