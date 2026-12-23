import { notFound, redirect } from "next/navigation";
import { ActivarAgenteClient } from "@/components/settings/activar-agente-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { esResponsableDelNegocio } from "@/server/agent/modulo";
import { politicaModuloAgente } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

/**
 * 2.2 — Ajustes → activar el módulo de agente (solo el responsable).
 * Deshabilitado, oculto: 404. Ya activado: los controles de gestión viven en
 * /agent. Habilitado sin activar y sin ser responsable: 404.
 */
export default async function ActivarAgentePage() {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  const politica = await politicaModuloAgente(session.organizationId);
  if (politica.estado === "deshabilitado") notFound();
  if (politica.estado === "activado") redirect("/agent");
  if (!esResponsableDelNegocio(session.role)) notFound();
  return <ActivarAgenteClient />;
}
