import { agentEnabled } from "@/server/agent-flag";
import { redirect } from "next/navigation";
import { AiClient } from "@/components/settings/ai-client";

export const dynamic = "force-dynamic";

export default function AiSettingsPage() {
  if (!agentEnabled()) redirect("/inbox");
  return <AiClient />;
}
