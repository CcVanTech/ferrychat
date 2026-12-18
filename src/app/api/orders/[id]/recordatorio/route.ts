import { eq } from "drizzle-orm";
import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const cuerpo = z.strictObject({
  at: z.string().datetime().nullable(),
  note: z.string().trim().max(200).nullable(),
});

/** Recordatorio de cobro: es interno, no envía nada al cliente. */
export const PUT = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const [fila] = await getDb()
    .update(schema.customerOrder)
    .set({
      paymentReminderAt: parsed.data.at ? new Date(parsed.data.at) : null,
      paymentReminderNote: parsed.data.at ? parsed.data.note || null : null,
    })
    .where(scoped(schema.customerOrder.organizationId, session.organizationId, eq(schema.customerOrder.id, id)))
    .returning({ id: schema.customerOrder.id });
  if (!fila) return apiError(404, "not_found", "Pedido no encontrado");
  const detalle = await detalleDePedido(session.organizationId, fila.id);
  return Response.json({ detalle });
});
