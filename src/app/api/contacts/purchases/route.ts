import { sesionPuede } from "@/server/business";
import { MENSAJE_SIN_PERMISO } from "@/lib/permisos";
import { withAuth } from "@/lib/api";
import { compras } from "@/server/contacts-directorio";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!(await sesionPuede(session, "resultados"))) return new Response(JSON.stringify({ error: { code: "forbidden", message: MENSAJE_SIN_PERMISO } }), { status: 403, headers: { "content-type": "application/json" } });
  return Response.json({ orders: await compras(session.organizationId) });
});
