import { withAuth } from "@/lib/api";
import { compras } from "@/server/contacts-directorio";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  return Response.json({ orders: await compras(session.organizationId) });
});
