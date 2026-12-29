import type { ModulosDelMenu } from "@/lib/nav";
import { isMockEnabled } from "@/lib/env";
import { politicaModuloAgente } from "@/server/agent/estado";
import { agendaEnabled } from "@/server/agenda/flag";
import { apiV1Enabled } from "@/server/api-v1/flag";
import { atribucionEnabled } from "@/server/attribution/flag";
import { isChannelEnabled } from "@/server/channels/enabled";
import { pedidosEnabled } from "@/server/orders/flag";

/** Módulos realmente activos, para pintar el menú y previsualizarlo en Equipo. */
export async function modulosDelMenu(organizationId: string): Promise<ModulosDelMenu> {
  return {
    agenda: agendaEnabled(),
    atribucion: atribucionEnabled(),
    instagram: isChannelEnabled("instagram"),
    messenger: isChannelEnabled("messenger"),
    tiktok: isChannelEnabled("tiktok"),
    api: apiV1Enabled(),
    pedidos: pedidosEnabled(),
    campanas: isMockEnabled(),
    agente: (await politicaModuloAgente(organizationId)).estado,
  };
}
