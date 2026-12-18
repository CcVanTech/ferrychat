import { Pipeline } from "@/components/ferrychat-pipeline/pipeline";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { sesionPuede } from "@/server/business";
import { getBranding } from "@/server/branding";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  const { currency } = await getBranding(session.organizationId);
  return <Pipeline currency={currency} puedeAdministrar={canConfigure(session.role)} verResultados={await sesionPuede(session, "resultados")} />;
}
