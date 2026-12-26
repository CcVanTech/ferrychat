import { notFound, redirect } from "next/navigation";
import { ActivarAgenteClient } from "@/components/settings/activar-agente-client";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { esResponsableDelNegocio } from "@/server/agent/modulo";
import { politicaModuloAgente } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

/**
 * 2.2 — Ajustes → activar el módulo de agente (solo el responsable).
 * Deshabilitado, oculto: 404. Ya activado: los controles de gestión viven en
 * /agent. Habilitado sin activar y sin ser responsable: 404.
 */
export default async function ActivarAgentePage() {
  const session = await sesionParaPagina("/settings/agent");
  const politica = await politicaModuloAgente(session.organizationId);
  if (politica.estado === "deshabilitado") notFound();
  if (politica.estado === "activado") redirect("/agent");
  if (!esResponsableDelNegocio(session.role)) notFound();
  return <ActivarAgenteClient />;
}
