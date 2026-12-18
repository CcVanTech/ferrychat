import { PagosCard } from "@/components/ferrychat-ajustes/negocio";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await getSessionOrNull();
  return <PagosCard puedeEditar={canConfigure(session?.role)} />;
}
