import { TeamClient } from "@/components/settings/team-client";
import { modulosDelMenu } from "@/server/modulos-del-menu";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  const sesion = await sesionParaPagina("/settings/team");
  // Solo el propietario gestiona permisos y ve la vista previa del menú.
  const modulos = sesion.role === "owner" ? await modulosDelMenu(sesion.organizationId) : undefined;
  return <TeamClient modulos={modulos} />;
}
