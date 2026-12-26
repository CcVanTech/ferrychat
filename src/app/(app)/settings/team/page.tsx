import { TeamClient } from "@/components/settings/team-client";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  await sesionParaPagina("/settings/team");
  return <TeamClient />;
}
