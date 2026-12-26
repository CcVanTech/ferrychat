import { notFound } from "next/navigation";
import { AiClient } from "@/components/settings/ai-client";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { politicaModuloAgente } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

export default async function AiSettingsPage() {
  const session = await sesionParaPagina("/settings/ai");
  if ((await politicaModuloAgente(session.organizationId)).estado !== "activado") {
    notFound();
  }
  return <AiClient />;
}
