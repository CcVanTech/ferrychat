import { withAuth, apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { createDraftOrder } from "@/server/orders/service";
import { resumenDeLineas } from "@/server/orders/detalle";
import { getBranding } from "@/server/branding";
import { fechaEntregaSchema } from "@/server/orders/entrega";
import { respuestaDeErrorDePedido } from "@/server/orders/errores";
import { pedidoConSaldo, sumaDeAbonos } from "@/server/orders/pagos";
import { resumenDeCobro } from "@/lib/cobro";

export const dynamic = "force-dynamic";

const draftSchema = z.object({
  contactId: z.string().min(1),
  conversationId: z.string().min(1).optional(),
  deliveryAddress: z.string().trim().max(1000).optional(),
  deliveryType: z.enum(["retiro", "domicilio"]).optional(),
  /** 087 — `AAAA-MM-DD` (fecha de entrega o de retiro) y dirección guardada del cliente (se copia su texto). */
  deliveryDate: fechaEntregaSchema.optional(),
  deliveryAddressId: z.string().min(1).max(100).optional(),
  note: z.string().trim().max(500).optional(),
  lines: z.array(z.object({
    inventoryItemId: z.string().min(1),
    quantity: z.number().int().positive().max(100_000),
  })).min(1).max(100),
}).strict();
const listaSchema = z.object({
  contactId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  cursor: z.string().min(1).optional(),
  before: z.string().min(1).optional(),
  conSaldo: z.enum(["true", "false", "1", "0"]).optional(),
}).strict();

export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = listaSchema.safeParse(params);
  if (!parsed.success) return apiError(422, "invalid_query", "Parámetros de pedidos inválidos");
  const { contactId, limit, conSaldo } = parsed.data;
  let cursor: { createdAt: string; id: string } | undefined;
  const token = parsed.data.cursor ?? parsed.data.before;
  if (token) {
    try {
      const decoded = JSON.parse(Buffer.from(token, "base64url").toString()) as { createdAt: string; id: string };
      if (typeof decoded.createdAt !== "string" || typeof decoded.id !== "string" || !decoded.id ||
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(?:\d{3})?Z$/.test(decoded.createdAt) ||
          Number.isNaN(Date.parse(decoded.createdAt)) ||
          new Date(decoded.createdAt).toISOString().slice(0, 19) !== decoded.createdAt.slice(0, 19)) throw new Error();
      cursor = decoded;
    } catch {
      return apiError(422, "invalid_query", "Cursor inválido");
    }
  }
  const orders = await getDb().select({
    order: schema.customerOrder,
    contactName: schema.contact.name,
    pagadoMinor: sumaDeAbonos(session.organizationId, schema.customerOrder.id),
    cursorFecha: sql<string>`to_char(${schema.customerOrder.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
  }).from(schema.customerOrder)
    .innerJoin(schema.contact, and(
      eq(schema.customerOrder.contactId, schema.contact.id),
      eq(schema.customerOrder.organizationId, schema.contact.organizationId)
    ))
    .where(scoped(schema.customerOrder.organizationId, session.organizationId,
      contactId ? eq(schema.customerOrder.contactId, contactId) : undefined,
      conSaldo === "true" || conSaldo === "1" ? pedidoConSaldo(session.organizationId) : undefined,
      cursor ? or(sql`${schema.customerOrder.createdAt} < ${cursor.createdAt}::timestamp`,
        and(sql`${schema.customerOrder.createdAt} = ${cursor.createdAt}::timestamp`, lt(schema.customerOrder.id, cursor.id))) : undefined))
    .orderBy(desc(schema.customerOrder.createdAt), desc(schema.customerOrder.id)).limit(limit + 1);
  const hasMore = orders.length > limit;
  orders.length = Math.min(orders.length, limit);
  const resumen = await resumenDeLineas(session.organizationId, orders.map(({ order }) => order.id));
  // Aditivo: la moneda de la organización (la misma con que POST guarda el borrador).
  const { currency } = await getBranding(session.organizationId);
  const ultimo = orders.at(-1);
  const nextCursor = hasMore && ultimo
    ? Buffer.from(JSON.stringify({ createdAt: ultimo.cursorFecha, id: ultimo.order.id })).toString("base64url")
    : null;
  return Response.json({
    currency,
    nextCursor,
    orders: orders.map(({ order, contactName, pagadoMinor }) => ({
      ...order, contactName,
      cobro: resumenDeCobro(order.totalMinor, [{ amountMinor: pagadoMinor }]),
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
  let order: Awaited<ReturnType<typeof createDraftOrder>>;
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
  return Response.json({ order: { ...order, cobro: resumenDeCobro(0, []) } }, { status: 201 });
});
