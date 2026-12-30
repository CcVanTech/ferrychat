import { redirect } from "next/navigation";
import { PipelineClient } from "@/components/pipeline/pipeline-client";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { getBranding } from "@/server/branding";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string | string[] }>;
}) {
  const { vista } = await searchParams;
  // 140 — La pestaña Promociones se mudó a `/promotions`; el enlace viejo redirige.
  if ((Array.isArray(vista) ? vista[0] : vista) === "promociones") redirect("/promotions");

  const session = await sesionParaPagina("/pipeline");
  const pedidos = pedidosEnabled() && permite(session, "pedidos.ver");
  const branding = await getBranding(session.organizationId);
  return (
    <PipelineClient
      pedidos={pedidos}
      currencyInicial={branding?.currency ?? DEFAULT_CURRENCY}
    />
  );
}
