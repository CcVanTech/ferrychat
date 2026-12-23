import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/**
 * 036 — El interruptor real del agente (`agent_profile.enabled`), resuelto en
 * el servidor. Es lo que decide si el CRM despacha los turnos y si el menú
 * muestra el área de inteligencia artificial.
 *
 * No confundir con tener un proveedor de IA configurado (solo permite pensar)
 * ni con `conversation.ai_enabled` (la pausa de un chat concreto).
 */
export async function agenteEncendido(organizationId: string): Promise<boolean> {
  const filas = await getDb()
    .select({ enabled: schema.agentProfile.enabled })
    .from(schema.agentProfile)
    .where(scoped(schema.agentProfile.organizationId, organizationId))
    .limit(1);
  return filas[0]?.enabled === true;
}
