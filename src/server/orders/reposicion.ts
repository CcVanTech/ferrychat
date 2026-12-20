import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { Reposicion } from "@/lib/inventario-reposicion";
import { adjustInventory } from "@/server/orders/service";

export async function guardarReposicion(
  articulo: { organizationId: string; itemId: string; actorUserId: string },
  reposicion: Reposicion
): Promise<boolean> {
  if (reposicion.modo === "llegada") {
    const ajuste = await adjustInventory({
      ...articulo,
      delta: reposicion.cantidad,
      reason: `Llegada por reposición (${reposicion.fecha})`,
      idempotencyKey: reposicion.idempotencyKey,
    }, reposicion.fecha);
    return ajuste !== null;
  }

  const tabla = schema.inventoryItem;
  const [item] = await getDb().update(tabla)
    .set({ restockDate: reposicion.fecha, updatedAt: new Date() })
    .where(scoped(tabla.organizationId, articulo.organizationId, eq(tabla.id, articulo.itemId)))
    .returning({ id: tabla.id });
  return Boolean(item);
}
