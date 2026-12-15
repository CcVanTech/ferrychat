import { notFound } from "next/navigation";
import { OrdersClient } from "@/components/orders/orders-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  if (!pedidosEnabled()) notFound();
  if (!(await getSessionOrNull())) notFound();
  return <OrdersClient />;
}
