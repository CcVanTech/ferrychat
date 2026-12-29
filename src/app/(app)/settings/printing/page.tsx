import { notFound } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { pedidosEnabled } from "@/server/orders/flag";
import { leerAjustesDeImpresion } from "@/server/orders/negocio";
import { AjustesImpresion } from "@/components/settings/ajustes-impresion";

export const dynamic = "force-dynamic";

export default async function PaginaDeImpresion() {
  if (!pedidosEnabled()) notFound();
  const sesion = await sesionParaPagina("/settings/printing");
  if (!sesion.efectivos && !canConfigure(sesion.role)) notFound();
  return <AjustesImpresion inicial={await leerAjustesDeImpresion(sesion.organizationId)} />;
}
