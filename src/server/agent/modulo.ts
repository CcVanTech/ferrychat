import { actorDe, conConstancia } from "@/server/actividad/constancia";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { cortarDespachosDeOrganizacion } from "./corte";
import { politicaModuloAgente, type PoliticaModuloAgente } from "./estado";

/**
 * 2.2 — Escrituras de la habilitación comercial local (operador) y de la
 * activación del negocio (responsable). Separadas de `estado.ts` para que la
 * lectura de la política siga siendo pura/sin efectos.
 */

/** Pura: solo el propietario del negocio es el «responsable» que activa. */
export function esResponsableDelNegocio(role: string | null | undefined): boolean {
  return role === "owner";
}

export type ResultadoActivacion =
  | { ok: true; estado: PoliticaModuloAgente; yaActivado: boolean }
  | { ok: false; status: number; code: string; message: string };

/**
 * Activa el módulo para la organización desde Ajustes. No toca
 * `agent_profile.enabled`: activar el módulo NO enciende respuestas
 * automáticas; ese interruptor sigue siendo aparte.
 */
export async function activarModuloPorResponsable(input: {
  organizationId: string;
  userId: string;
  role: string | null | undefined;
}): Promise<ResultadoActivacion> {
  const politica = await politicaModuloAgente(input.organizationId);
  if (politica.estado === "deshabilitado") {
    return {
      ok: false,
      status: 404,
      code: "module_disabled",
      message: "El módulo de agente de IA no está habilitado en esta instancia",
    };
  }
  if (!esResponsableDelNegocio(input.role)) {
    return {
      ok: false,
      status: 403,
      code: "forbidden",
      message: "Solo el responsable del negocio puede activar el módulo de agente de IA",
    };
  }
  if (politica.estado === "activado") {
    return { ok: true, estado: politica, yaActivado: true };
  }

  const ahora = new Date();
  const updated = await conConstancia<{ organizationId: string }[]>(
    (r) => (r.length ? { organizationId: input.organizationId, actor: actorDe(input), accion: "agente.activado" } : null),
    (tx) => tx
    .update(schema.agentModule)
    .set({
      activated: true,
      activatedAt: ahora,
      activatedByUserId: input.userId,
      updatedAt: ahora,
    })
    .where(
      scoped(
        schema.agentModule.organizationId,
        input.organizationId,
        eq(schema.agentModule.commercialEnabled, true)
      )
    )
    .returning({ organizationId: schema.agentModule.organizationId }));
  if (!updated[0]) {
    return {
      ok: false,
      status: 409,
      code: "sin_habilitacion_comercial",
      message: "Falta la habilitación comercial local del operador",
    };
  }
  return {
    ok: true,
    estado: await politicaModuloAgente(input.organizationId),
    yaActivado: false,
  };
}

/**
 * Habilitación comercial local (solo operador, por CLI). Al retirarla se
 * desactiva y se cortan los despachos pendientes/revisados de esa
 * organización sin borrar mensajes.
 */
export async function habilitarComercialLocal(input: {
  organizationId: string;
  habilitar: boolean;
}): Promise<PoliticaModuloAgente> {
  const db = getDb();
  const ahora = new Date();
  if (input.habilitar) {
    await db
      .insert(schema.agentModule)
      .values({
        organizationId: input.organizationId,
        commercialEnabled: true,
        commercialEnabledAt: ahora,
        activated: false,
        createdAt: ahora,
        updatedAt: ahora,
      })
      .onConflictDoUpdate({
        target: schema.agentModule.organizationId,
        set: {
          commercialEnabled: true,
          commercialEnabledAt: ahora,
          updatedAt: ahora,
        },
      });
  } else {
    await db
      .update(schema.agentModule)
      .set({
        commercialEnabled: false,
        activated: false,
        activatedAt: null,
        activatedByUserId: null,
        updatedAt: ahora,
      })
      .where(
        scoped(schema.agentModule.organizationId, input.organizationId)
      );
    await cortarDespachosDeOrganizacion(input.organizationId, "habilitación comercial retirada");
  }
  return politicaModuloAgente(input.organizationId);
}
