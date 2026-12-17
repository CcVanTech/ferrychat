import { sesionPuede } from "@/server/business";
import { MENSAJE_SIN_PERMISO } from "@/lib/permisos";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { adjustInventory } from "@/server/orders/service";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
const adjustment = z.object({
  delta: z.number().int().min(-2_000_000_000).max(2_000_000_000).refine((v) => v !== 0),
  reason: z.string().trim().min(1).max(300),
  idempotencyKey: z.string().min(8).max(120),
}).strict();

export const POST = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!(await sesionPuede(session, "inventario"))) return apiError(403, "forbidden", MENSAJE_SIN_PERMISO);
  const parsed = await parseBody(request, adjustment);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const result = await adjustInventory({
    organizationId: session.organizationId, itemId: id, actorUserId: session.userId, ...parsed.data,
  });
  if (!result) return apiError(409, "stock_insufficient_or_item_missing", "No se pudo aplicar el ajuste");
  return Response.json(result);
});
