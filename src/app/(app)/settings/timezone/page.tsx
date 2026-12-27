import { ZonaHorariaClient } from "@/components/settings/zona-horaria-client";
import { businessTimezone } from "@/server/analytics/period";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function ZonaHorariaPage() {
  const session = await sesionParaPagina("/settings/timezone");
  return (
    <div className="max-w-2xl">
      <ZonaHorariaClient inicial={await businessTimezone(session.organizationId)} />
    </div>
  );
}
