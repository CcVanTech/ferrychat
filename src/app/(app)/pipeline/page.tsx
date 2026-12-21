import { PipelineClient } from "@/components/pipeline/pipeline-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { getBranding } from "@/server/branding";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  const session = await getSessionOrNull();
  const pedidos = pedidosEnabled();
  const branding = session ? await getBranding(session.organizationId) : null;
  return (
    <PipelineClient
      pedidos={pedidos}
      puedeAdministrarPromos={pedidos && canConfigure(session?.role)}
      currencyInicial={branding?.currency ?? DEFAULT_CURRENCY}
    />
  );
}
