import { notFound } from "next/navigation";
import { Pedidos } from "@/components/ferrychat-pedidos/pedidos";
import { getBranding } from "@/server/branding";
import { getSessionOrNull } from "@/lib/auth/session";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  if (!pedidosEnabled()) notFound();
  const session = await getSessionOrNull();
  if (!session) notFound();
  const { name } = await getBranding(session.organizationId);
  return <Pedidos negocio={name} />;
}
