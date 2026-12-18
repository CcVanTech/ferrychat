import { agentEnabled } from "@/server/agent-flag";
import { redirect } from "next/navigation";
import { AgentClient } from "@/components/agent/agent-client";

export const dynamic = "force-dynamic";

export default function AgentPage() {
  if (!agentEnabled()) redirect("/inbox");
  return <AgentClient />;
}
