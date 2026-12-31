import { and, count, desc, eq, gte, ilike, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { patronIlike } from "@/lib/listado";
import { paginaEfectiva, totalDePaginas } from "@/lib/movimientos-pagina";

export type MovimientoDto = {
  id: string; inventoryItemId: string; itemName: string; itemSku: string;
  kind: "ajuste" | "confirmacion" | "cancelacion"; quantityDelta: number;
  stockAfter: number; reason: string; orderId: string | null; createdAt: Date;
};

/**
 * Una página numerada de movimientos, más recientes primero. Offset (no
 * keyset): con números de página la persona salta a cualquiera. El orden
 * `(created_at, id)` desc es total y el corte `created_at <= corte` fija el
 * conjunto inicial: lo insertado después no se cuela al navegar con la misma
 * referencia. El artículo (`itemId`) es el alcance de la trazabilidad; tipo,
 * búsqueda y fechas son filtros de la persona. Una página fuera de rango cae
 * a la última válida y la respuesta dice cuál se sirvió.
 */
export async function listarMovimientos(input: {
  organizationId: string;
  limite: number;
  pagina: number;
  kind?: MovimientoDto["kind"];
  itemId?: string;
  /** Búsqueda libre: motivo, nombre/SKU del artículo o id del pedido. */
  q?: string;
  /** Desde (inclusivo) y hasta (exclusivo), ya resueltos por la ruta. */
  desde?: Date;
  hasta?: Date;
  /** Corte estable de la consulta (mismo reloj que `created_at`). */
  corte?: string;
}): Promise<{
  items: MovimientoDto[];
  total: number;
  totalGeneral: number;
  pagina: number;
  paginas: number;
  desde: number;
  hasta: number;
}> {
  const m = schema.inventoryMovement;
  const item = schema.inventoryItem;
  const base: SQL[] = [];
  if (input.itemId) base.push(eq(m.inventoryItemId, input.itemId));
  if (input.corte) base.push(sql`${m.createdAt} <= ${input.corte}::timestamp`);
  const propios: SQL[] = [];
  if (input.kind) propios.push(eq(m.kind, input.kind));
  if (input.q) {
    const patron = patronIlike(input.q);
    const coincide = or(
      ilike(m.reason, patron),
      ilike(item.name, patron),
      ilike(item.sku, patron),
      ilike(m.orderId, patron)
    );
    if (coincide) propios.push(coincide);
  }
  if (input.desde) propios.push(gte(m.createdAt, input.desde));
  if (input.hasta) propios.push(lt(m.createdAt, input.hasta));
  const db = getDb();
  // El artículo tiene que ser del mismo negocio que el movimiento.
  const join = and(eq(item.id, m.inventoryItemId), eq(item.organizationId, m.organizationId))!;

  // El conteo comparte el join: el filtro `q` mira nombre y SKU del artículo.
  const [fila] = await db
    .select({ n: count() })
    .from(m)
    .innerJoin(item, join)
    .where(scoped(m.organizationId, input.organizationId, ...base, ...propios));
  const total = Number(fila?.n ?? 0);
  const hayFiltros = Boolean(input.kind || input.q || input.desde || input.hasta);
  let totalGeneral = total;
  if (hayFiltros) {
    const [general] = await db
      .select({ n: count() })
      .from(m)
      .innerJoin(item, join)
      .where(scoped(m.organizationId, input.organizationId, ...base));
    totalGeneral = Number(general?.n ?? 0);
  }
  const pagina = paginaEfectiva(input.pagina, total, input.limite);
  const paginas = totalDePaginas(total, input.limite);
  if (total === 0) {
    return { items: [], total, totalGeneral, pagina, paginas, desde: 0, hasta: 0 };
  }

  const desdeIdx = (pagina - 1) * input.limite;
  const items = await db
    .select({
      id: m.id, inventoryItemId: m.inventoryItemId, kind: m.kind,
      quantityDelta: m.quantityDelta, stockAfter: m.stockAfter, reason: m.reason,
      orderId: m.orderId, createdAt: m.createdAt,
      itemName: item.name, itemSku: item.sku,
    })
    .from(m)
    .innerJoin(item, join)
    .where(scoped(m.organizationId, input.organizationId, ...base, ...propios))
    .orderBy(desc(m.createdAt), desc(m.id))
    .limit(input.limite)
    .offset(desdeIdx);
  return {
    items,
    total,
    totalGeneral,
    pagina,
    paginas,
    desde: desdeIdx + 1,
    hasta: desdeIdx + items.length,
  };
}
