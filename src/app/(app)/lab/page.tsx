import { agentEnabled } from "@/server/agent-flag";
import { redirect } from "next/navigation";
import { LabClient } from "@/components/lab/lab-client";

export const dynamic = "force-dynamic";

export default function LabPage() {
  if (!agentEnabled()) redirect("/inbox");
  return <LabClient />;
}
