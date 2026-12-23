import { notFound, redirect } from "next/navigation";
import { LabClient } from "@/components/lab/lab-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { politicaModuloAgente } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

export default async function LabPage() {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if ((await politicaModuloAgente(session.organizationId)).estado !== "activado") {
    notFound();
  }
  return <LabClient />;
}
