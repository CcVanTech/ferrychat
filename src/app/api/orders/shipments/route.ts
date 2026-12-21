import { apiError, parseBody, withAuth } from "@/lib/api";
import { cambioDeEnvioSchema } from "@/lib/envios";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { cambiarEnvios, listarEnvios } from "@/server/orders/envios";

export const dynamic = "force-dynamic";

/** 092 — Envíos: pedidos a domicilio en Confirmado/Preparando. Cualquier miembro puede verlos y cambiarlos. */
export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  return Response.json({ orders: await listarEnvios(session.organizationId) });
});

/** Día de despacho y/o estado de envío de uno o varios pedidos, todo o nada. No toca el estado del pedido. */
export const PATCH = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, cambioDeEnvioSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await cambiarEnvios({ ...parsed.data, organizationId: session.organizationId });
  if (resultado.ok) return Response.json({ orders: resultado.orders });
  if (resultado.reason === "not_found") {
    return apiError(404, "not_found", "Algún pedido no existe. No se cambió ninguno.", { orderIds: resultado.orderIds });
  }
  return apiError(409, "envio_no_elegible",
    "Solo se pueden programar pedidos a domicilio confirmados o en preparación. No se cambió ninguno.",
    { orderIds: resultado.orderIds });
});
