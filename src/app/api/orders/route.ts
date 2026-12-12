import { withAuth, apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { and, desc, eq } from "drizzle-orm";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { createDraftOrder } from "@/server/orders/service";
import { resumenDeLineas } from "@/server/orders/detalle";
import { getBranding } from "@/server/branding";
import { respuestaDeErrorDePedido } from "@/server/orders/errores";

export const dynamic = "force-dynamic";

const draftSchema = z.object({
  contactId: z.string().min(1),
  conversationId: z.string().min(1).optional(),
  deliveryAddress: z.string().trim().max(1000).optional(),
  deliveryType: z.enum(["retiro", "domicilio"]).optional(),
  note: z.string().trim().max(500).optional(),
  lines: z.array(z.object({
    inventoryItemId: z.string().min(1),
    quantity: z.number().int().positive().max(100_000),
  })).min(1).max(100),
}).strict();

export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const contactId = new URL(request.url).searchParams.get("contactId");
  if (contactId !== null && !z.string().min(1).safeParse(contactId).success) {
    return apiError(422, "invalid_query", "contactId inválido");
  }
  const orders = await getDb().select({
    order: schema.customerOrder,
    contactName: schema.contact.name,
  }).from(schema.customerOrder)
    .innerJoin(schema.contact, and(
      eq(schema.customerOrder.contactId, schema.contact.id),
      eq(schema.customerOrder.organizationId, schema.contact.organizationId)
    ))
    .where(scoped(schema.customerOrder.organizationId, session.organizationId,
      contactId ? eq(schema.customerOrder.contactId, contactId) : undefined))
    .orderBy(desc(schema.customerOrder.createdAt));
  const resumen = await resumenDeLineas(session.organizationId, orders.map(({ order }) => order.id));
  // Aditivo: la moneda de la organización (la misma con que POST guarda el borrador).
  const { currency } = await getBranding(session.organizationId);
  return Response.json({
    currency,
    orders: orders.map(({ order, contactName }) => ({
      ...order, contactName,
      lines: resumen.get(order.id)?.lines ?? [],
      lineCount: resumen.get(order.id)?.lineCount ?? 0,
    })),
  });
});

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, draftSchema);
  if (!parsed.ok) return parsed.response;
  const { currency } = await getBranding(session.organizationId);
  let order: { id: string } | null;
  try {
    order = await createDraftOrder({
      ...parsed.data,
      organizationId: session.organizationId,
      currency,
    });
  } catch (error) {
    const tipado = respuestaDeErrorDePedido(error);
    if (!tipado) throw error;
    return apiError(tipado.status, tipado.code, tipado.message);
  }
  if (!order) return apiError(422, "invalid_order", "Contacto, conversación o artículos inválidos");
  return Response.json({ order }, { status: 201 });
});
