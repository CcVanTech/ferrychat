import { actorDe, anotar } from "@/server/actividad/constancia";
import { asc, desc, eq, gte, ilike, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { patronIlike } from "@/lib/listado";
import { revocarAutorizacionPrecioPorCambio } from "@/server/orders/autorizacion-precio";
import {
  catalogoACsv, claveSku, leerCsvInventario, movimientosACsv, planificarImportacion,
  type ArticuloActual, type ArticuloCsv, type FilaPlan, type ResumenPlan,
} from "@/lib/inventario-csv";

/** Tope de filas de una exportación de movimientos; si hay más, se avisa. */
export const EXPORT_MOVIMIENTOS_MAX = 50_000;

export async function exportarCatalogoCsv(organizationId: string): Promise<string> {
  const rows = await getDb().select().from(schema.inventoryItem)
    .where(scoped(schema.inventoryItem.organizationId, organizationId))
    .orderBy(asc(schema.inventoryItem.sku));
  return catalogoACsv(rows);
}

export async function exportarMovimientosCsv(input: {
  organizationId: string;
  kind?: "ajuste" | "confirmacion" | "cancelacion";
  itemId?: string;
  q?: string;
  desde?: Date;
  hasta?: Date;
}): Promise<{ csv: string; truncado: boolean }> {
  const m = schema.inventoryMovement;
  const filtros: SQL[] = [];
  if (input.kind) filtros.push(eq(m.kind, input.kind));
  if (input.itemId) filtros.push(eq(m.inventoryItemId, input.itemId));
  if (input.q) {
    const patron = patronIlike(input.q);
    const coincide = or(
      ilike(m.reason, patron),
      ilike(schema.inventoryItem.name, patron),
      ilike(schema.inventoryItem.sku, patron),
      ilike(m.orderId, patron)
    );
    if (coincide) filtros.push(coincide);
  }
  if (input.desde) filtros.push(gte(m.createdAt, input.desde));
  if (input.hasta) filtros.push(lt(m.createdAt, input.hasta));
  const rows = await getDb()
    .select({
      createdAt: m.createdAt, kind: m.kind, quantityDelta: m.quantityDelta, stockAfter: m.stockAfter,
      reason: m.reason, itemName: schema.inventoryItem.name, itemSku: schema.inventoryItem.sku,
      actorName: schema.user.name, actorEmail: schema.user.email,
    })
    .from(m)
    .innerJoin(schema.inventoryItem, eq(schema.inventoryItem.id, m.inventoryItemId))
    .leftJoin(schema.user, eq(schema.user.id, m.actorUserId))
    .where(scoped(m.organizationId, input.organizationId, ...filtros))
    .orderBy(desc(m.createdAt), desc(m.id))
    .limit(EXPORT_MOVIMIENTOS_MAX + 1);
  const truncado = rows.length > EXPORT_MOVIMIENTOS_MAX;
  const csv = movimientosACsv(rows.slice(0, EXPORT_MOVIMIENTOS_MAX).map((r) => ({
    ...r, actor: r.actorName ?? r.actorEmail ?? null,
  })));
  return { csv, truncado };
}

/* ───────────── Importar ───────────── */

export type VistaPrevia =
  | { ok: true; resumen: ResumenPlan; filas: FilaPlan[] }
  | { ok: false; error: string };

async function catalogoActual(
  db: Pick<ReturnType<typeof getDb>, "select">, organizationId: string
) {
  return db.select().from(schema.inventoryItem)
    .where(scoped(schema.inventoryItem.organizationId, organizationId));
}

const indexar = (rows: Array<typeof schema.inventoryItem.$inferSelect>) =>
  new Map<string, ArticuloActual>(rows.map((r) => [claveSku(r.sku), {
    id: r.id, sku: r.sku, name: r.name, unit: r.unit, priceMinor: r.priceMinor, taxRateBps: r.taxRateBps,
    stock: r.stock, minimumStock: r.minimumStock, active: r.active,
  }]));

/** No escribe nada. Propone «actualizar» para los SKU existentes que cambian. */
export async function previsualizarImportacion(organizationId: string, csv: string): Promise<VistaPrevia> {
  const lectura = leerCsvInventario(csv);
  if (!lectura.ok) return lectura;
  const existentes = indexar(await catalogoActual(getDb(), organizationId));
  const plan = planificarImportacion(lectura.filas, existentes, { actualizarExistentes: true });
  return { ok: true, resumen: plan.resumen, filas: plan.filas };
}

export type ResultadoImportacion =
  | { ok: true; backupId: string | null; resumen: ResumenPlan; filas: FilaPlan[] }
  | { ok: false; error: string };

/**
 * Aplica las filas válidas en UNA transacción: el respaldo del catálogo previo
 * y las altas/cambios entran juntos o no entra nada (si falla algo, tampoco
 * queda respaldo ni `backupId`). Se vuelve a planificar dentro de la
 * transacción, con las filas del catálogo bloqueadas, para decidir contra el
 * estado real y no contra el de la vista previa.
 *
 * NO crea movimientos de stock: es carga de catálogo. La existencia del CSV
 * es existencia inicial de un SKU nuevo y se ignora en uno existente.
 */
export async function aplicarImportacion(input: {
  organizationId: string; actorUserId: string; csv: string; actualizarExistentes: boolean;
}): Promise<ResultadoImportacion> {
  const lectura = leerCsvInventario(input.csv);
  if (!lectura.ok) return lectura;
  return getDb().transaction(async (tx) => {
    const filasActuales = await tx.select().from(schema.inventoryItem)
      .where(scoped(schema.inventoryItem.organizationId, input.organizationId))
      .orderBy(sql`${schema.inventoryItem.id} collate "C"`)
      .for("update");
    const plan = planificarImportacion(lectura.filas, indexar(filasActuales), {
      actualizarExistentes: input.actualizarExistentes,
    });
    const escribir = plan.filas.filter((f) => f.accion === "crear" || f.accion === "actualizar");
    if (escribir.length === 0) return { ok: true as const, backupId: null, resumen: plan.resumen, filas: plan.filas };

    const backupId = newId("inventoryImportBackup");
    await tx.insert(schema.inventoryImportBackup).values({
      id: backupId, organizationId: input.organizationId, actorUserId: input.actorUserId,
      payload: filasActuales, summary: plan.resumen,
    });
    const ahora = new Date();
    const actualesPorId = new Map(filasActuales.map((f) => [f.id, f]));
    for (const fila of escribir) {
      const d = fila.datos!;
      if (fila.accion === "crear") {
        await tx.insert(schema.inventoryItem).values({
          id: newId("inventoryItem"), organizationId: input.organizationId, sku: d.sku, name: d.name,
          unit: d.unit, priceMinor: d.priceMinor, taxRateBps: d.taxRateBps, stock: d.stock,
          minimumStock: d.minimumStock, active: d.active,
        });
      } else {
        // La existencia no se toca: solo cambia con ajustes (con movimiento).
        const anterior = actualesPorId.get(fila.itemId!);
        await tx.update(schema.inventoryItem).set({
          name: d.name, unit: d.unit, priceMinor: d.priceMinor, taxRateBps: d.taxRateBps,
          minimumStock: d.minimumStock, active: d.active, updatedAt: ahora,
        }).where(scoped(schema.inventoryItem.organizationId, input.organizationId,
          eq(schema.inventoryItem.id, fila.itemId!)));
        if (anterior && anterior.priceMinor !== d.priceMinor) {
          await revocarAutorizacionPrecioPorCambio(tx, {
            organizationId: input.organizationId, itemId: anterior.id, actorUserId: input.actorUserId,
            priceMinorAnterior: anterior.priceMinor, costMinorAnterior: anterior.costMinor,
            priceMinorNuevo: d.priceMinor, costMinorNuevo: anterior.costMinor,
          });
        }
      }
    }
    await anotar(tx, {
      organizationId: input.organizationId, actor: actorDe({ userId: input.actorUserId }), accion: "datos.importados",
      despues: { tipoDatos: "inventario", cantidad: escribir.length },
    });
    return { ok: true as const, backupId, resumen: plan.resumen, filas: plan.filas };
  });
}

/** Respaldo como CSV; `null` si no existe o es de otra organización. */
export async function respaldoComoCsv(organizationId: string, backupId: string): Promise<string | null> {
  const [fila] = await getDb().select().from(schema.inventoryImportBackup).where(scoped(
    schema.inventoryImportBackup.organizationId, organizationId,
    eq(schema.inventoryImportBackup.id, backupId)
  )).limit(1);
  if (!fila) return null;
  const items = (fila.payload as ArticuloCsv[]).slice()
    .sort((a, b) => a.sku.localeCompare(b.sku));
  return catalogoACsv(items);
}
