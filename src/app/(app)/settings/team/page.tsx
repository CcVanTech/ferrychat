import { PermisosCard } from "@/components/ferrychat-ajustes/negocio";
import { TeamClient } from "@/components/settings/team-client";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  const session = await getSessionOrNull();
  return (
    <div className="space-y-6">
      <TeamClient />
      <PermisosCard puedeEditar={canConfigure(session?.role)} />
    </div>
  );
}
