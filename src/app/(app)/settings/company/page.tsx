import { notFound, redirect } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { pedidosEnabled } from "@/server/orders/flag";
import { leerAjustesDeEmpresa } from "@/server/orders/negocio";
import { AjustesEmpresa } from "@/components/settings/ajustes-empresa";

export const dynamic = "force-dynamic";

export default async function PaginaDeEmpresa() {
  if (!pedidosEnabled()) notFound();
  const sesion = await getSessionOrNull();
  if (!sesion) redirect("/login");
  if (!canConfigure(sesion.role)) notFound();
  return <AjustesEmpresa inicial={await leerAjustesDeEmpresa(sesion.organizationId)} />;
}
