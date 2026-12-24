import { notFound } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { pedidosEnabled } from "@/server/orders/flag";
import { leerAjustesDePagos } from "@/server/orders/pagos";
import { AjustesPagos } from "@/components/settings/ajustes-pagos";

export const dynamic = "force-dynamic";

export default async function PaginaDePagos() {
  if (!pedidosEnabled()) notFound();
  const sesion = await sesionParaPagina("/settings/payments");
  if (!sesion.efectivos && !canConfigure(sesion.role)) notFound();
  return <AjustesPagos inicial={await leerAjustesDePagos(sesion.organizationId)} />;
}
