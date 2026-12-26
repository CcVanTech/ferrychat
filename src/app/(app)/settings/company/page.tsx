import { notFound } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { pedidosEnabled } from "@/server/orders/flag";
import { leerAjustesDeEmpresa } from "@/server/orders/negocio";
import { AjustesEmpresa } from "@/components/settings/ajustes-empresa";

export const dynamic = "force-dynamic";

export default async function PaginaDeEmpresa() {
  if (!pedidosEnabled()) notFound();
  const sesion = await sesionParaPagina("/settings/company");
  if (!sesion.efectivos && !canConfigure(sesion.role)) notFound();
  return <AjustesEmpresa inicial={await leerAjustesDeEmpresa(sesion.organizationId)} />;
}
