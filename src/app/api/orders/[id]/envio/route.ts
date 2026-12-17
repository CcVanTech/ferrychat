import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { detalleDePedido } from "@/server/orders/detalle";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const cuerpo = z.strictObject({
  shipDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  shipmentState: z.enum(["en_camino"]).nullable().optional(),
}).refine((v) => v.shipDate !== undefined || v.shipmentState !== undefined, { message: "Indica qué cambiar" });

/**
 * Fecha de envío y «En camino». «En camino» es solo del envío: no toca los
 * estados del pedido (confirmado → preparando → entregado).
 */
export const PUT = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const o = schema.customerOrder;
  const abiertos: Array<"borrador" | "confirmado" | "preparando"> = parsed.data.shipmentState ? ["confirmado", "preparando"] : ["borrador", "confirmado", "preparando"];
  const filas = await getDb().update(o)
    .set({
      ...(parsed.data.shipDate !== undefined && { shipDate: parsed.data.shipDate }),
      ...(parsed.data.shipmentState !== undefined && { shipmentState: parsed.data.shipmentState }),
      updatedAt: new Date(),
    })
    .where(scoped(o.organizationId, session.organizationId, and(eq(o.id, id), inArray(o.status, abiertos))))
    .returning({ id: o.id });
  if (!filas[0]) {
    return apiError(409, "estado_no_permite", parsed.data.shipmentState
      ? "Solo un pedido confirmado o en preparación puede ir «en camino»."
      : "Este pedido ya no admite fecha de envío.");
  }
  return Response.json({ detalle: await detalleDePedido(session.organizationId, id) });
});
