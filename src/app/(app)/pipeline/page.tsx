import { PipelineClient } from "@/components/pipeline/pipeline-client";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { canConfigure } from "@/lib/auth/roles";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { getBranding } from "@/server/branding";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  const session = await sesionParaPagina("/pipeline");
  const pedidos = pedidosEnabled() && permite(session, "pedidos.ver");
  const branding = session ? await getBranding(session.organizationId) : null;
  return (
    <PipelineClient
      pedidos={pedidos}
      puedeAdministrarPromos={pedidos && permite(session, "promociones.gestionar", canConfigure(session.role))}
      puedeAnalizarCostosPromos={pedidos && permite(session, "promociones.gestionar", canConfigure(session.role)) && permite(session, "inventario.costos", canConfigure(session.role))}
      currencyInicial={branding?.currency ?? DEFAULT_CURRENCY}
    />
  );
}
