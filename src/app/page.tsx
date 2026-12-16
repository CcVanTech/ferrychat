import { agentEnabled } from "@/server/agent-flag";
import { redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { guideFirst } from "@/server/onboarding/guide";

export const dynamic = "force-dynamic";

/**
 * La raíz decide a dónde se entra (issue #86): mientras falte un paso de la
 * guía de inicio o el agente siga apagado, a `/onboarding`; con todo listo,
 * a la Bandeja como siempre. Sin sesión, `/inbox` manda al login.
 */
export default async function Home() {
  const session = await getSessionOrNull();
  // Sin la bandera del agente no hay guía de inicio: se entra a la Bandeja.
  if (session && agentEnabled() && (await guideFirst(session))) redirect("/onboarding");
  redirect("/inbox");
}
