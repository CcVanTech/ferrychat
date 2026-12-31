import { asc, eq } from "drizzle-orm";
import { schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { Ejecutor } from "@/server/actividad/constancia";

/**
 * 137 — Lo que toca borrar una etapa: la etapa, la de destino y las tarjetas
 * que se mueven. La pantalla, la API, el MCP y su confirmación leen por aquí.
 *
 * Con `bloquear`, las filas quedan tomadas en un orden ÚNICO, para que dos
 * borrados (el mismo, o cruzados A→B y B→A) esperen en vez de enredarse:
 *  1. las tarjetas de la etapa, por id (el orden de un movimiento: tarjeta y
 *     después etapa);
 *  2. las dos etapas, por id: la que se borra para escribir y la de destino
 *     compartida, que no estorba a quien mueve tarjetas hacia ella;
 *  3. las tarjetas otra vez: con la etapa tomada ya no puede entrar ninguna.
 */
export async function leerBorradoDeEtapa(
  db: Ejecutor, organizationId: string, origenId: string, destinoId: string | undefined, bloquear: boolean,
) {
  const l = schema.lead;
  const t = schema.pipelineStage;
  const tarjetas = async () => {
    const q = db.select({ id: l.id }).from(l)
      .where(scoped(l.organizationId, organizationId, eq(l.stageId, origenId)))
      .orderBy(asc(l.id));
    return (await (bloquear ? q.for("update") : q)).map((x) => x.id);
  };
  if (bloquear) await tarjetas();
  const etapas = new Map<string, typeof t.$inferSelect>();
  const ids = [...new Set(destinoId ? [origenId, destinoId] : [origenId])].sort();
  for (const id of ids) {
    const q = db.select().from(t).where(scoped(t.organizationId, organizationId, eq(t.id, id))).limit(1);
    const [fila] = await (bloquear ? q.for(id === origenId ? "update" : "share") : q);
    if (fila) etapas.set(id, fila);
  }
  return {
    origen: etapas.get(origenId),
    destino: destinoId ? etapas.get(destinoId) : undefined,
    tarjetas: await tarjetas(),
  };
}
