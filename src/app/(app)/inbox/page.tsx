import { InboxClient } from "@/components/inbox/inbox-client";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { CHANNEL_ORDER } from "@/lib/channels";
import { enabledChannels } from "@/server/channels/enabled";
import { pedidosEnabled } from "@/server/orders/flag";
import { moduloAgenteActivado } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  /**
   * 014 — Qué bandejas existen se decide en el servidor, no mirando los datos.
   * Si se dedujera de las conversaciones cargadas, la marca de canal aparecería
   * y desaparecería sola: una instancia con Instagram encendido pero sin DMs
   * todavía se vería como una instancia de un solo canal, y el primer mensaje
   * repintaría la lista entera.
   */
  const enabled = enabledChannels();
  const channels = CHANNEL_ORDER.filter((c) => enabled.has(c));

  // 026 — Eliminar una conversación es de quien administra el negocio. El
  // servidor lo exige en la ruta; esto solo decide si la opción se enseña.
  const session = await getSessionOrNull();
  // 2.2 — La Bandeja manual con el módulo de agente de IA no activado no
  // pinta tarjetas ni acciones de IA; los indicadores humanos siguen.
  const agenteIa = session ? await moduloAgenteActivado(session.organizationId) : false;

  return (
    <InboxClient
      channels={channels}
      canDelete={canConfigure(session?.role)}
      pedidos={pedidosEnabled()}
      agenteIa={agenteIa}
    />
  );
}
