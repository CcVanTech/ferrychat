import { notFound } from "next/navigation";
import { AdsClient } from "@/components/settings/ads-client";
import { atribucionEnabled } from "@/server/attribution/flag";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function AdsSettingsPage() {
  // Sin la bandera esta pantalla no existe en esta instancia.
  if (!atribucionEnabled()) notFound();
  await sesionParaPagina("/settings/ads");
  return <AdsClient />;
}
