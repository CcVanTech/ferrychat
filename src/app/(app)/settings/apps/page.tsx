import { notFound } from "next/navigation";
import { OAuthApps } from "@/components/settings/oauth-apps";
import { apiV1Enabled } from "@/server/api-v1/flag";
import { origenPublico } from "@/server/api-v1/docs";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

/** Ajustes → Apps conectadas: las de cada persona. Solo existe con `API_V1=on`. */
export default async function MisAppsPage() {
  if (!apiV1Enabled()) notFound();
  await sesionParaPagina("/settings/apps");
  return (
    <div className="max-w-3xl">
      <OAuthApps origen={origenPublico()} propias />
    </div>
  );
}
