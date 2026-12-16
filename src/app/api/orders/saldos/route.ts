import { withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { saldosPendientes } from "@/server/orders/saldos";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  return Response.json({ saldos: await saldosPendientes(session.organizationId) });
});
