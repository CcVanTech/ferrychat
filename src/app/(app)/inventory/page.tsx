import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { getBranding } from "@/server/branding";
import { pedidosEnabled } from "@/server/orders/flag";
import { Inventario } from "@/components/ferrychat-inventario/inventario";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  if (!pedidosEnabled()) notFound();
  const session = await getSessionOrNull();
  if (!session) notFound();
  const { currency } = await getBranding(session.organizationId);
  return <Inventario currency={currency} puedeAdministrar={canConfigure(session.role)} />;
}
