import { notFound, redirect } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { pedidosEnabled } from "@/server/orders/flag";
import { leerAjustesDeImpresion } from "@/server/orders/negocio";
import { AjustesImpresion } from "@/components/settings/ajustes-impresion";

export const dynamic = "force-dynamic";

export default async function PaginaDeImpresion() {
  if (!pedidosEnabled()) notFound();
  const sesion = await getSessionOrNull();
  if (!sesion) redirect("/login");
  if (!canConfigure(sesion.role)) notFound();
  return <AjustesImpresion inicial={await leerAjustesDeImpresion(sesion.organizationId)} />;
}
