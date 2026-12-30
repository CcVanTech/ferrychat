import { sesionParaPagina } from "@/server/permisos/paginas";
import { todayInTz } from "@/lib/time/slots";
import { getBranding } from "@/server/branding";
import { agendaEnabled } from "@/server/agenda/flag";
import { businessTimezone } from "@/server/analytics/period";
import { ResultsClient } from "@/components/results/results-client";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { pedidosEnabled } from "@/server/orders/flag";
import { permite } from "@/server/permisos/politica";

export const dynamic = "force-dynamic";

/**
 * 019 — Resultados. Siempre disponible: no depende de nada externo, así que no
 * lleva bandera (spec 019, D3).
 *
 * Moneda, zona y "hoy" se resuelven en el servidor y bajan como props: si los
 * pidiera el cliente, la pantalla pintaría un instante con la moneda o el día
 * equivocados, y los atajos del rango no coincidirían con los del servidor.
 */
export default async function ResultsPage() {
  // El layout ya manda al login sin sesión; esto es por si la página se
  // resuelve primero.
  const session = await sesionParaPagina("/results");
  const [branding, timezone, agente] = await Promise.all([
    getBranding(session.organizationId),
    businessTimezone(session.organizationId),
    moduloAgenteActivado(session.organizationId),
  ]);
  return (
    <ResultsClient
      currency={branding.currency}
      agenda={agendaEnabled()}
      today={todayInTz(new Date(), timezone)}
      timezone={timezone}
      agente={agente}
      pedidos={pedidosEnabled() && permite(session, "pedidos.ver")}
      bandeja={permite(session, "conversaciones.ver")}
    />
  );
}
