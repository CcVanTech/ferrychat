import { notFound, redirect } from "next/navigation";
import { OnboardingClient } from "@/components/onboarding/onboarding-client";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { canConfigure } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { guideStatus } from "@/server/onboarding/guide";
import { politicaModuloAgente } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

/**
 * La guía se resuelve en el servidor en cada visita: el dueño va a Agente o
 * a WhatsApp, vuelve por el menú y ve su avance sin recargar nada a mano.
 */
export default async function OnboardingPage() {
  const session = await sesionParaPagina("/onboarding");
  if (!permite(session, "negocio.configurar", canConfigure(session.role))) redirect(session.efectivos ? "/" : "/inbox");
  // 2.2 — La guía configura el agente de IA: con el módulo no activado no
  // existe (404) y no se pinta ninguna referencia a IA.
  if ((await politicaModuloAgente(session.organizationId)).estado !== "activado") {
    notFound();
  }
  const [guide, [profile]] = await Promise.all([
    guideStatus(session.organizationId),
    getDb()
      .select({ name: schema.agentProfile.name })
      .from(schema.agentProfile)
      .where(scoped(schema.agentProfile.organizationId, session.organizationId))
      .limit(1),
  ]);
  return (
    <OnboardingClient guide={guide} agentName={profile?.name?.trim() || null} />
  );
}
