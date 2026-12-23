import { notFound, redirect } from "next/navigation";
import { AgentClient } from "@/components/agent/agent-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { politicaModuloAgente } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

export default async function AgentPage() {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if ((await politicaModuloAgente(session.organizationId)).estado !== "activado") {
    notFound();
  }
  return <AgentClient />;
}
