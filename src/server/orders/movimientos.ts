import { count, desc, eq, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { paginaEfectiva, totalDePaginas } from "@/lib/movimientos-pagina";

export type MovimientoDto = {
  id: string; inventoryItemId: string; itemName: string; itemSku: string;
  kind: "ajuste" | "confirmacion" | "cancelacion"; quantityDelta: number;
  stockAfter: number; reason: string; orderId: string | null; createdAt: Date;
};

/**
 * Una página numerada de movimientos, más recientes primero. Offset (no
 * keyset): con números de página la persona salta a cualquiera; el costo es
 * que un movimiento nuevo entre dos consultas puede mover una fila de página.
 * El orden `(created_at, id)` desc es total, así que una misma consulta nunca
 * repite ni pierde filas. Una página fuera de rango cae a la última válida y
 * la respuesta dice cuál se sirvió.
 */
export async function listarMovimientos(input: {
  organizationId: string;
  limite: number;
  pagina: number;
  kind?: MovimientoDto["kind"];
  itemId?: string;
}): Promise<{ items: MovimientoDto[]; total: number; pagina: number; paginas: number }> {
  const m = schema.inventoryMovement;
  const filtros: SQL[] = [];
  if (input.kind) filtros.push(eq(m.kind, input.kind));
  if (input.itemId) filtros.push(eq(m.inventoryItemId, input.itemId));
  const donde = scoped(m.organizationId, input.organizationId, ...filtros);
  const db = getDb();

  const [fila] = await db.select({ n: count() }).from(m).where(donde);
  const total = fila?.n ?? 0;
  const pagina = paginaEfectiva(input.pagina, total, input.limite);
  const paginas = totalDePaginas(total, input.limite);
  if (total === 0) return { items: [], total, pagina, paginas };

  const items = await db
    .select({
      id: m.id, inventoryItemId: m.inventoryItemId, kind: m.kind,
      quantityDelta: m.quantityDelta, stockAfter: m.stockAfter, reason: m.reason,
      orderId: m.orderId, createdAt: m.createdAt,
      itemName: schema.inventoryItem.name, itemSku: schema.inventoryItem.sku,
    })
    .from(m)
    .innerJoin(schema.inventoryItem, eq(schema.inventoryItem.id, m.inventoryItemId))
    .where(donde)
    .orderBy(desc(m.createdAt), desc(m.id))
    .limit(input.limite)
    .offset((pagina - 1) * input.limite);
  return { items, total, pagina, paginas };
}
