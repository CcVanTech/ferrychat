import { redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { guideFirst } from "@/server/onboarding/guide";
import { tienePerfil } from "@/server/permisos/politica";
import { appNavGroups } from "@/lib/nav";
import { pedidosEnabled } from "@/server/orders/flag";
import { agendaEnabled } from "@/server/agenda/flag";
import { moduloAgenteActivado } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

/**
 * La raíz decide a dónde se entra (issue #86): mientras falte un paso de la
 * guía de inicio o el agente siga apagado, a `/onboarding`; con todo listo,
 * a la Bandeja como siempre. Sin sesión, `/inbox` manda al login.
 */
export default async function Home() {
  const session = await getSessionOrNull();
  if (session && !tienePerfil(session)) redirect("/sin-acceso");
  if (session && await guideFirst(session)) redirect("/onboarding");
  if (session?.efectivos) {
    const grupos = appNavGroups({
      pedidos: pedidosEnabled(), agenda: agendaEnabled(), agente: await moduloAgenteActivado(session.organizationId),
      permisos: session.efectivos.permitidos,
    });
    redirect(grupos[0]?.items[0]?.href ?? "/settings/appearance");
  }
  redirect("/inbox");
}
