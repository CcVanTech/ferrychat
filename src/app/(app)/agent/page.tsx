import { notFound } from "next/navigation";
import { AgentClient } from "@/components/agent/agent-client";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { politicaModuloAgente } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

export default async function AgentPage() {
  const session = await sesionParaPagina("/agent");
  if ((await politicaModuloAgente(session.organizationId)).estado !== "activado") {
    notFound();
  }
  return <AgentClient />;
}
