import { ZonaHorariaClient } from "@/components/settings/zona-horaria-client";
import { opcionesDeZona } from "@/lib/zonas-horarias";
import { businessTimezone } from "@/server/analytics/period";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function ZonaHorariaPage() {
  const session = await sesionParaPagina("/settings/timezone");
  const zona = await businessTimezone(session.organizationId);
  return (
    <div className="max-w-2xl">
      <ZonaHorariaClient inicial={zona} opciones={opcionesDeZona(new Date(), zona)} />
    </div>
  );
}
