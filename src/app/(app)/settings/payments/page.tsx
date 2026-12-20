import { notFound, redirect } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { pedidosEnabled } from "@/server/orders/flag";
import { leerAjustesDePagos } from "@/server/orders/pagos";
import { AjustesPagos } from "@/components/settings/ajustes-pagos";

export const dynamic = "force-dynamic";

export default async function PaginaDePagos() {
  if (!pedidosEnabled()) notFound();
  const sesion = await getSessionOrNull();
  if (!sesion) redirect("/login");
  if (!canConfigure(sesion.role)) notFound();
  return <AjustesPagos inicial={await leerAjustesDePagos(sesion.organizationId)} />;
}
