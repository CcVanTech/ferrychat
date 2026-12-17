import { eq, inArray, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { normalizarCodigo, rechazoDeCodigo, type MotivoRechazo, type TipoPromo } from "@/lib/promos";

const p = schema.promoCode;
const pi = schema.promoCodeItem;
const o = schema.customerOrder;

export type PromoDto = {
  id: string; code: string; description: string | null; network: string | null; kind: TipoPromo;
  valueMinor: number; appliesToAll: boolean; itemIds: string[]; validFrom: string | null; validTo: string | null;
  maxUses: number | null; active: boolean; uses: number;
};

/** Pedidos vigentes (no cancelados) que ya usaron cada código. */
async function usosPorCodigo(organizationId: string) {
  const filas = await getDb()
    .select({ id: o.promoCodeId, n: sql<number>`count(*)::int` })
    .from(o)
    .where(scoped(o.organizationId, organizationId, sql`${o.promoCodeId} is not null`, ne(o.status, "cancelado"), ne(o.status, "borrador")))
    .groupBy(o.promoCodeId);
  return new Map(filas.map((f) => [f.id, f.n]));
}

export async function listarPromos(organizationId: string): Promise<PromoDto[]> {
  const db = getDb();
  const [codigos, items, usos] = await Promise.all([
    db.select().from(p).where(scoped(p.organizationId, organizationId)).orderBy(p.createdAt),
    db.select({ promoId: pi.promoId, itemId: pi.inventoryItemId }).from(pi)
      .innerJoin(p, eq(p.id, pi.promoId)).where(scoped(p.organizationId, organizationId)),
    usosPorCodigo(organizationId),
  ]);
  return codigos.map((c) => ({
    id: c.id, code: c.code, description: c.description, network: c.network, kind: c.kind, valueMinor: c.valueMinor,
    appliesToAll: c.appliesToAll, itemIds: items.filter((i) => i.promoId === c.id).map((i) => i.itemId),
    validFrom: c.validFrom, validTo: c.validTo, maxUses: c.maxUses, active: c.active, uses: usos.get(c.id) ?? 0,
  }));
}

export type DatosPromo = {
  code: string; description?: string | null; network?: string | null; kind: TipoPromo; valueMinor: number;
  appliesToAll: boolean; itemIds: string[]; validFrom?: string | null; validTo?: string | null;
  maxUses?: number | null; active: boolean;
};

export type ResultadoPromo = "ok" | "existe" | "no_existe" | "productos_invalidos";

async function productosDelNegocio(organizationId: string, ids: string[]) {
  if (ids.length === 0) return true;
  const filas = await getDb().select({ id: schema.inventoryItem.id }).from(schema.inventoryItem)
    .where(scoped(schema.inventoryItem.organizationId, organizationId, inArray(schema.inventoryItem.id, ids)));
  return filas.length === new Set(ids).size;
}

async function guardarProductos(promoId: string, appliesToAll: boolean, ids: string[]) {
  await getDb().delete(pi).where(eq(pi.promoId, promoId));
  if (!appliesToAll && ids.length > 0) {
    await getDb().insert(pi).values([...new Set(ids)].map((inventoryItemId) => ({ promoId, inventoryItemId })));
  }
}

export async function crearPromo(organizationId: string, d: DatosPromo): Promise<ResultadoPromo> {
  const code = normalizarCodigo(d.code);
  if (!(await productosDelNegocio(organizationId, d.itemIds))) return "productos_invalidos";
  const id = newId("promoCode");
  const filas = await getDb().insert(p).values({
    id, organizationId, code, description: d.description || null, network: d.network || null, kind: d.kind,
    valueMinor: d.valueMinor, appliesToAll: d.appliesToAll, validFrom: d.validFrom || null, validTo: d.validTo || null,
    maxUses: d.maxUses ?? null, active: d.active,
  }).onConflictDoNothing().returning({ id: p.id });
  if (!filas[0]) return "existe";
  await guardarProductos(id, d.appliesToAll, d.itemIds);
  return "ok";
}

export async function editarPromo(organizationId: string, id: string, d: DatosPromo): Promise<ResultadoPromo> {
  const code = normalizarCodigo(d.code);
  if (!(await productosDelNegocio(organizationId, d.itemIds))) return "productos_invalidos";
  const [otro] = await getDb().select({ id: p.id }).from(p).where(scoped(p.organizationId, organizationId, eq(p.code, code), ne(p.id, id))).limit(1);
  if (otro) return "existe";
  const filas = await getDb().update(p).set({
    code, description: d.description || null, network: d.network || null, kind: d.kind, valueMinor: d.valueMinor,
    appliesToAll: d.appliesToAll, validFrom: d.validFrom || null, validTo: d.validTo || null, maxUses: d.maxUses ?? null, active: d.active,
  }).where(scoped(p.organizationId, organizationId, eq(p.id, id))).returning({ id: p.id });
  if (!filas[0]) return "no_existe";
  await guardarProductos(id, d.appliesToAll, d.itemIds);
  return "ok";
}

/** Borra el código; los pedidos que lo usaron conservan el texto y el descuento. */
export async function eliminarPromo(organizationId: string, id: string): Promise<boolean> {
  const filas = await getDb().delete(p).where(scoped(p.organizationId, organizationId, eq(p.id, id))).returning({ id: p.id });
  return filas.length > 0;
}

export type ResultadoAplicar = { ok: true } | { ok: false; motivo: MotivoRechazo | "no_existe" | "pedido_no_borrador" | "pedido_no_existe" };

/** Aplica (o quita, con `code: null`) el código de un borrador. */
export async function aplicarCodigo(organizationId: string, orderId: string, code: string | null, hoy: string): Promise<ResultadoAplicar> {
  const db = getDb();
  const [pedido] = await db.select({ status: o.status }).from(o).where(scoped(o.organizationId, organizationId, eq(o.id, orderId))).limit(1);
  if (!pedido) return { ok: false, motivo: "pedido_no_existe" };
  if (pedido.status !== "borrador") return { ok: false, motivo: "pedido_no_borrador" };
  if (code === null) {
    await db.update(o).set({ promoCodeId: null, promoCode: null, discountMinor: 0, updatedAt: new Date() })
      .where(scoped(o.organizationId, organizationId, eq(o.id, orderId)));
    return { ok: true };
  }
  const todos = await listarPromos(organizationId);
  const promo = todos.find((x) => x.code === normalizarCodigo(code));
  if (!promo) return { ok: false, motivo: "no_existe" };
  const lineas = await db.select({ itemId: schema.customerOrderLine.inventoryItemId }).from(schema.customerOrderLine)
    .where(scoped(schema.customerOrderLine.organizationId, organizationId, eq(schema.customerOrderLine.orderId, orderId)));
  const motivo = rechazoDeCodigo(promo, { hoy, usos: promo.uses, itemIdsDelPedido: lineas.map((l) => l.itemId) });
  if (motivo) return { ok: false, motivo };
  await db.update(o).set({ promoCodeId: promo.id, promoCode: promo.code, updatedAt: new Date() })
    .where(scoped(o.organizationId, organizationId, eq(o.id, orderId)));
  return { ok: true };
}

/** El código de un pedido tal como vale hoy, para calcular su descuento al confirmar. */
export async function promoDeCalculo(organizationId: string, promoCodeId: string | null) {
  if (!promoCodeId) return null;
  const todos = await listarPromos(organizationId);
  const x = todos.find((c) => c.id === promoCodeId);
  return x ? { kind: x.kind, valueMinor: x.valueMinor, appliesToAll: x.appliesToAll, itemIds: x.itemIds } : null;
}

