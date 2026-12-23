import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/**
 * 2.2 — La ÚNICA política del módulo de agente de IA (C04/P4).
 *
 * Tres niveles distintos, cada uno con su dueño:
 *
 *  1. `AGENTE_IA` (despliegue, entorno):
 *     - `off` → veto absoluto: el módulo no existe para nadie.
 *     - `on` → habilita el flujo comercial: la organización lo ve solo si el
 *       operador la habilitó y el responsable la activó en Ajustes.
 *     - ausente → compatibilidad de actualización: conserva lo que ya estaba
 *       activo (la migración 0047 marcó a quien tenía `agent_profile.enabled`
 *       y aquí también se reconoce un perfil encendido) y no expone el módulo
 *       a nadie más; sin `on` no hay activación nueva.
 *
 *  2. `agent_module.commercial_enabled` (habilitación comercial local): la
 *     escribe SOLO el operador de la instancia (CLI local, sin servidor
 *     central ni licencias). Por organización.
 *
 *  3. `agent_module.activated` (activación del negocio): la activa SOLO el
 *     responsable (`owner`) desde Ajustes, con la habilitación comercial ya
 *     puesta. Activarlo NO enciende respuestas automáticas.
 *
 * Aparte de todo esto, `agent_profile.enabled` sigue siendo EXCLUSIVAMENTE
 * el interruptor de respuestas automáticas, y `conversation.ai_enabled` /
 * `handoff_at` son la pausa por conversación. Un módulo activado con las
 * respuestas apagadas conserva sus controles de gestión.
 */

export type NivelDespliegueAgente = "on" | "off" | "ausente";

export type EstadoModuloAgente =
  | "deshabilitado"
  | "habilitado_sin_activar"
  | "activado";

export type MotivoEstadoModulo =
  | "despliegue_off"
  | "sin_habilitacion_comercial"
  | "pendiente_activacion"
  | "habilitado"
  | "preservado"
  | "legado_activo"
  | "sin_modulo";

export type FilaModuloAgente = {
  commercialEnabled: boolean;
  activated: boolean;
};

export type PoliticaModuloAgente = {
  estado: EstadoModuloAgente;
  /** Despliegue leído al evaluar. */
  nivel: NivelDespliegueAgente;
  /** Llave comercial local tal como está en la base. */
  comercialHabilitado: boolean;
  /** Activación del negocio tal como está en la base. */
  activado: boolean;
  /** `agent_profile.enabled` (solo relevante en el modo de actualización). */
  perfilActivo: boolean;
  motivo: MotivoEstadoModulo;
  /** Atajo: `estado === "activado"`. */
  activo: boolean;
  /** Atajo: `estado === "habilitado_sin_activar"`. */
  pendienteActivacion: boolean;
};

/** Pura: `AGENTE_IA` ausente no es `off` ni `on`; un valor desconocido veta. */
export function parseNivelAgenteIa(raw: string | undefined | null): NivelDespliegueAgente {
  if (raw === undefined || raw === null) return "ausente";
  const v = raw.trim().toLowerCase();
  if (v === "") return "ausente";
  if (["on", "1", "true", "si", "sí"].includes(v)) return "on";
  if (["off", "0", "false", "no"].includes(v)) return "off";
  return "off";
}

/** Pura: los tres niveles → estado efectivo del módulo. */
export function evaluarModuloAgente(input: {
  nivel: NivelDespliegueAgente;
  modulo?: FilaModuloAgente | null;
  perfilActivo?: boolean;
}): PoliticaModuloAgente {
  const comercialHabilitado = input.modulo?.commercialEnabled === true;
  const activado = input.modulo?.activated === true;
  const perfilActivo = input.perfilActivo === true;
  const base = {
    nivel: input.nivel,
    comercialHabilitado,
    activado,
    perfilActivo,
  };

  const construir = (
    estado: EstadoModuloAgente,
    motivo: MotivoEstadoModulo
  ): PoliticaModuloAgente => ({
    ...base,
    estado,
    motivo,
    activo: estado === "activado",
    pendienteActivacion: estado === "habilitado_sin_activar",
  });

  if (input.nivel === "off") return construir("deshabilitado", "despliegue_off");

  if (input.nivel === "on") {
    if (!comercialHabilitado) {
      return construir("deshabilitado", "sin_habilitacion_comercial");
    }
    if (!activado) return construir("habilitado_sin_activar", "pendiente_activacion");
    return construir("activado", "habilitado");
  }

  // Ausencia: solo lo que ya estaba activo sigue activo. La migración dejó
  // `commercial_enabled` + `activated`; el perfil encendido cubre una base que
  // llegó a este código sin esa fila. Nunca abre la puerta a una activación
  // nueva (eso exige `AGENTE_IA=on`).
  if (comercialHabilitado && activado) return construir("activado", "preservado");
  if (perfilActivo) return construir("activado", "legado_activo");
  return construir("deshabilitado", "sin_modulo");
}

/** Lee la política de una organización (sin caché: refleja el estado al momento). */
export async function politicaModuloAgente(
  organizationId: string
): Promise<PoliticaModuloAgente> {
  const db = getDb();
  const [modulos, perfiles] = await Promise.all([
    db
      .select({
        commercialEnabled: schema.agentModule.commercialEnabled,
        activated: schema.agentModule.activated,
      })
      .from(schema.agentModule)
      .where(scoped(schema.agentModule.organizationId, organizationId))
      .limit(1),
    db
      .select({ enabled: schema.agentProfile.enabled })
      .from(schema.agentProfile)
      .where(scoped(schema.agentProfile.organizationId, organizationId))
      .limit(1),
  ]);
  return evaluarModuloAgente({
    nivel: parseNivelAgenteIa(process.env.AGENTE_IA),
    modulo: modulos[0] ?? null,
    perfilActivo: perfiles[0]?.enabled === true,
  });
}

/** ¿El módulo está activado para esta organización? */
export async function moduloAgenteActivado(organizationId: string): Promise<boolean> {
  return (await politicaModuloAgente(organizationId)).estado === "activado";
}

/**
 * 036 — El interruptor real del agente (`agent_profile.enabled`), resuelto en
 * el servidor. Es lo que decide si el CRM despacha los turnos y si el agente
 * contesta automáticamente.
 *
 * No confundir con el módulo (política de arriba), con tener un proveedor de
 * IA configurado (solo permite pensar) ni con `conversation.ai_enabled` (la
 * pausa de un chat concreto).
 */
export async function agenteEncendido(organizationId: string): Promise<boolean> {
  const filas = await getDb()
    .select({ enabled: schema.agentProfile.enabled })
    .from(schema.agentProfile)
    .where(scoped(schema.agentProfile.organizationId, organizationId))
    .limit(1);
  return filas[0]?.enabled === true;
}
