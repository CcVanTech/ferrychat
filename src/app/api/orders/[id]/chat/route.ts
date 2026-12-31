import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { chatDelPedido } from "@/server/orders/chat";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const idPedido = z.string().max(64).regex(/^ord_[A-Za-z0-9_-]+$/);

/** 135 — El momento del chat en que se creó el pedido. Exige ver pedidos y conversaciones. */
export const GET = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const id = idPedido.safeParse((await context.params).id);
  const chat = id.success ? await chatDelPedido(session.organizationId, id.data) : null;
  if (!chat) return apiError(404, "not_found", "Este pedido no tiene un chat al que ir");
  return Response.json(chat);
});
