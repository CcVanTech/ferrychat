import { apiError, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { chatDelPedido } from "@/server/orders/chat";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** 135 — El momento del chat en que se creó el pedido. Exige ver pedidos y conversaciones. */
export const GET = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await context.params;
  const chat = await chatDelPedido(session.organizationId, id);
  if (!chat) return apiError(404, "not_found", "Este pedido no tiene un chat al que ir");
  return Response.json(chat);
});
