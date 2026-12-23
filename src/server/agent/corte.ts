import { eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { moduloAgenteActivado } from "./estado";

/**
 * 2.2 — Cortar el despacho cuando el módulo de agente de IA no está activado.
 *
 * No se borra ningún mensaje: la recepción y la atención manual siguen. Lo
 * que se cancela son los turnos que el CRM tenía en el outbox:
 *  · `pendiente` / `en_vuelo` → `descartado` (nunca se envían al cerebro).
 *  · `entregado` sin revisar → se marca `safety_net_at` para que la red de
 *    seguridad no lo relance ni traspase cuando el módulo vuelva.
 *
 * Así, al reactivar el módulo, los pendientes obsoletos no se reenvían: los
 * turnos nuevos se encolan de cero.
 */
export const MOTIVO_CORTE_MODULO = "módulo de agente de IA no habilitado";

export type ResultadoCorte = { descartados: number; revisados: number };

export async function cortarDespachosDeOrganizacion(
  organizationId: string,
  motivo: string = MOTIVO_CORTE_MODULO
): Promise<ResultadoCorte> {
  const db = getDb();
  const ahora = new Date();
  const descartados = await db
    .update(schema.dispatch)
    .set({
      status: "descartado",
      leasedUntil: null,
      lastError: motivo.slice(0, 300),
      updatedAt: ahora,
    })
    .where(
      scoped(
        schema.dispatch.organizationId,
        organizationId,
        inArray(schema.dispatch.status, ["pendiente", "en_vuelo"])
      )
    )
    .returning({ id: schema.dispatch.id });

  const revisados = await db
    .update(schema.dispatch)
    .set({ safetyNetAt: ahora })
    .where(
      scoped(
        schema.dispatch.organizationId,
        organizationId,
        eq(schema.dispatch.status, "entregado"),
        isNull(schema.dispatch.safetyNetAt)
      )
    )
    .returning({ id: schema.dispatch.id });

  return { descartados: descartados.length, revisados: revisados.length };
}

/** Recorre las organizaciones con despachos y corta las que no tienen módulo. */
export async function cortarDespachosSinModulo(): Promise<{
  organizaciones: number;
  descartados: number;
}> {
  const db = getDb();
  const orgs = await db
    .selectDistinct({ organizationId: schema.dispatch.organizationId })
    .from(schema.dispatch);
  let organizaciones = 0;
  let descartados = 0;
  for (const { organizationId } of orgs) {
    if (await moduloAgenteActivado(organizationId)) continue;
    const r = await cortarDespachosDeOrganizacion(organizationId);
    organizaciones++;
    descartados += r.descartados;
  }
  return { organizaciones, descartados };
}
