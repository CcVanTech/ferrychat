import { InboxClient } from "@/components/inbox/inbox-client";
import { demoDisponible } from "@/lib/demos";
import { canConfigure } from "@/lib/auth/roles";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { CHANNEL_ORDER } from "@/lib/channels";
import { enabledChannels } from "@/server/channels/enabled";
import { pedidosEnabled } from "@/server/orders/flag";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { puedeUsarPrivacidad } from "@/server/privacidad/guardia";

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
  const session = await sesionParaPagina("/inbox");
  // 2.2 — La Bandeja manual con el módulo de agente de IA no activado no
  // pinta tarjetas ni acciones de IA; los indicadores humanos siguen.
  const agenteIa = await moduloAgenteActivado(session.organizationId);

  return (
    <InboxClient
      demoDisponible={demoDisponible()}
      channels={channels}
      canDelete={permite(session, "conversaciones.eliminar", canConfigure(session.role))}
      pedidos={pedidosEnabled() && permite(session, "pedidos.ver")}
      agenteIa={agenteIa}
      puedeAbonar={pedidosEnabled() && permite(session, "pedidos.ver") && permite(session, "abonos.registrar")}
      puedePrivacidad={puedeUsarPrivacidad(session)}
    />
  );
}
