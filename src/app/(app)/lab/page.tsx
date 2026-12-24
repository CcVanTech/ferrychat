import { notFound } from "next/navigation";
import { LabClient } from "@/components/lab/lab-client";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { politicaModuloAgente } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

export default async function LabPage() {
  const session = await sesionParaPagina("/lab");
  if ((await politicaModuloAgente(session.organizationId)).estado !== "activado") {
    notFound();
  }
  return <LabClient />;
}
