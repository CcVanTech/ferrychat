import { notFound } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { pedidosEnabled } from "@/server/orders/flag";
import { leerAjustesDePagos } from "@/server/orders/pagos";
import { leerModalidadPredeterminada } from "@/server/orders/modalidades-cobro";
import { AjustesPagos } from "@/components/settings/ajustes-pagos";

export const dynamic = "force-dynamic";

export default async function PaginaDePagos() {
  if (!pedidosEnabled()) notFound();
  const sesion = await sesionParaPagina("/settings/payments");
  if (!sesion.efectivos && !canConfigure(sesion.role)) notFound();
  const [inicial, modalidadInicial] = await Promise.all([
    leerAjustesDePagos(sesion.organizationId),
    leerModalidadPredeterminada(sesion.organizationId),
  ]);
  return <AjustesPagos inicial={inicial} modalidadInicial={modalidadInicial} />;
}
