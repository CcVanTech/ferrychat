import type { ActorAuditoria } from "@/server/permisos/auditoria";
import { dejar } from "@/server/actividad/constancia";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { validarNombreCategoria } from "@/lib/inventario-categorias";
import { esClaveIcono } from "@/lib/inventario-iconos";

/**
 * 081 — Categorías del catálogo. Esta es la ÚNICA puerta que escribe
 * `inventory_category` (y `category_id` al borrar una categoría). Toda consulta
 * va por `scoped()` con la organización de la sesión.
 */

export type CategoriaDto = {
  id: string; name: string; position: number; active: boolean;
  icon: string | null; itemCount: number;
};

type FilaCategoria = typeof schema.inventoryCategory.$inferSelect;

function codigoDeError(error: unknown): string | undefined {
  return (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
}

function aDto(fila: FilaCategoria, itemCount: number): CategoriaDto {
  return {
    id: fila.id, name: fila.name, position: fila.position, active: fila.active,
    icon: fila.icon, itemCount,
  };
}

/** Un ícono ausente se conserva, `null` lo quita, una clave de la lista lo fija. */
function iconoValido(icon: string | null | undefined): boolean {
  return icon === undefined || icon === null || esClaveIcono(icon);
}

/** Categorías por posición con su conteo de artículos (activos e inactivos), en una sola consulta. */
export async function listarCategorias(organizationId: string): Promise<{
  categories: CategoriaDto[]; uncategorized: number;
}> {
  const db = getDb();
  const cat = schema.inventoryCategory;
  const item = schema.inventoryItem;
  const filas = await db.select({
    categoria: cat,
    total: sql<number>`count(${item.id})::int`,
  }).from(cat)
    .leftJoin(item, and(eq(item.categoryId, cat.id), eq(item.organizationId, cat.organizationId)))
    .where(scoped(cat.organizationId, organizationId))
    .groupBy(cat.id)
    .orderBy(asc(cat.position), asc(cat.createdAt));
  const [sin] = await db.select({ total: sql<number>`count(*)::int` }).from(item).where(scoped(
    item.organizationId, organizationId, sql`${item.categoryId} IS NULL`
  ));
  return {
    categories: filas.map((f) => aDto(f.categoria, f.total)),
    uncategorized: sin?.total ?? 0,
  };
}

export type CrearCategoriaResultado =
  | { status: "ok"; category: CategoriaDto }
  | { status: "existe" }
  | { status: "nombre_invalido"; message: string }
  | { status: "icono_invalido" };

export async function crearCategoria(input: {
  organizationId: string; name: string; icon?: string | null;
}, actor?: ActorAuditoria): Promise<CrearCategoriaResultado> {
  const nombre = validarNombreCategoria(input.name);
  if (!nombre.ok) return { status: "nombre_invalido", message: nombre.message };
  if (!iconoValido(input.icon)) return { status: "icono_invalido" };
  const cat = schema.inventoryCategory;
  return getDb().transaction(async (tx): Promise<CrearCategoriaResultado> => {
    const [maximo] = await tx.select({ valor: sql<number>`coalesce(max(${cat.position}), -1)::int` })
      .from(cat).where(scoped(cat.organizationId, input.organizationId));
    const [fila] = await tx.insert(cat).values({
      id: newId("inventoryCategory"), organizationId: input.organizationId,
      name: nombre.name, nameKey: nombre.nameKey, icon: input.icon ?? null,
      position: (maximo?.valor ?? -1) + 1,
    }).onConflictDoNothing({ target: [cat.organizationId, cat.nameKey] }).returning();
    if (!fila) return { status: "existe" };
    await dejar(tx, actor, input.organizationId, "categoria.creada", "categoria", fila.id);
    return { status: "ok", category: aDto(fila, 0) };
  });
}

export type ActualizarCategoriaResultado =
  | { status: "ok"; category: CategoriaDto }
  | { status: "not_found" }
  | { status: "existe" }
  | { status: "nombre_invalido"; message: string }
  | { status: "icono_invalido" };

export async function actualizarCategoria(input: {
  organizationId: string; categoryId: string;
  name?: string; active?: boolean; icon?: string | null;
}, actor?: ActorAuditoria): Promise<ActualizarCategoriaResultado> {
  const cat = schema.inventoryCategory;
  let cambios: { name: string; nameKey: string } | null = null;
  if (input.name !== undefined) {
    const nombre = validarNombreCategoria(input.name);
    if (!nombre.ok) return { status: "nombre_invalido", message: nombre.message };
    cambios = { name: nombre.name, nameKey: nombre.nameKey };
  }
  if (!iconoValido(input.icon)) return { status: "icono_invalido" };
  try {
    const [fila] = await getDb().transaction(async (tx) => {
      const filas = await tx.update(cat).set({
        ...(cambios ?? {}),
        ...(input.active !== undefined && { active: input.active }),
        ...(input.icon !== undefined && { icon: input.icon }),
        updatedAt: new Date(),
      }).where(scoped(cat.organizationId, input.organizationId, eq(cat.id, input.categoryId))).returning();
      if (filas[0]) await dejar(tx, actor, input.organizationId, "categoria.editada", "categoria", filas[0].id);
      return filas;
    });
    if (!fila) return { status: "not_found" };
    const [conteo] = await getDb().select({ total: sql<number>`count(*)::int` }).from(schema.inventoryItem).where(scoped(
      schema.inventoryItem.organizationId, input.organizationId,
      eq(schema.inventoryItem.categoryId, fila.id)
    ));
    return { status: "ok", category: aDto(fila, conteo?.total ?? 0) };
  } catch (error) {
    if (codigoDeError(error) === "23505") return { status: "existe" };
    throw error;
  }
}

export type OrdenarCategoriasResultado =
  | { status: "ok" }
  | { status: "orden_incompleto" }
  | { status: "not_found" };

/** Reescribe `position` 0..n-1 con la lista completa de ids, de forma atómica. */
export async function ordenarCategorias(input: {
  organizationId: string; ids: string[];
}, actor?: ActorAuditoria): Promise<OrdenarCategoriasResultado> {
  const cat = schema.inventoryCategory;
  return getDb().transaction(async (tx): Promise<OrdenarCategoriasResultado> => {
    // Se bloquean las filas para que una alta concurrente no deje la lista incompleta a medias.
    const existentes = await tx.select({ id: cat.id }).from(cat)
      .where(scoped(cat.organizationId, input.organizationId)).for("update");
    const conocidos = new Set(existentes.map((f) => f.id));
    if (input.ids.some((id) => !conocidos.has(id))) return { status: "not_found" };
    const pedidos = new Set(input.ids);
    if (pedidos.size !== input.ids.length || pedidos.size !== conocidos.size) {
      return { status: "orden_incompleto" };
    }
    for (const [posicion, id] of input.ids.entries()) {
      await tx.update(cat).set({ position: posicion, updatedAt: new Date() })
        .where(scoped(cat.organizationId, input.organizationId, eq(cat.id, id)));
    }
    await dejar(tx, actor, input.organizationId, "categoria.editada");
    return { status: "ok" };
  });
}

export type EliminarCategoriaResultado =
  | { status: "ok"; moved: number }
  | { status: "not_found" }
  | { status: "con_articulos"; count: number }
  | { status: "move_to_invalido" }
  | { status: "conflicto" };

/**
 * Elimina una categoría. Con artículos exige `moveTo` (`"none"` o el id de OTRA
 * categoría activa): reasigna y borra en UNA transacción con la categoría
 * bloqueada. Si una asignación concurrente llega tarde, la FK (NO ACTION)
 * responde 23503 → `conflicto`, reintentable.
 */
export async function eliminarCategoria(input: {
  organizationId: string; categoryId: string; moveTo?: string;
}, actor?: ActorAuditoria): Promise<EliminarCategoriaResultado> {
  const cat = schema.inventoryCategory;
  const item = schema.inventoryItem;
  try {
    return await getDb().transaction(async (tx): Promise<EliminarCategoriaResultado> => {
      const [fila] = await tx.select({ id: cat.id }).from(cat)
        .where(scoped(cat.organizationId, input.organizationId, eq(cat.id, input.categoryId)))
        .limit(1).for("update");
      if (!fila) return { status: "not_found" };

      const [conteo] = await tx.select({ total: sql<number>`count(*)::int` }).from(item).where(scoped(
        item.organizationId, input.organizationId, eq(item.categoryId, fila.id)
      ));
      const total = conteo?.total ?? 0;
      let moved = 0;
      if (total > 0) {
        if (input.moveTo === undefined) return { status: "con_articulos", count: total };
        let destino: string | null = null;
        if (input.moveTo !== "none") {
          if (input.moveTo === fila.id) return { status: "move_to_invalido" };
          const [otra] = await tx.select({ id: cat.id }).from(cat).where(scoped(
            cat.organizationId, input.organizationId, eq(cat.id, input.moveTo), eq(cat.active, true)
          )).limit(1).for("share");
          if (!otra) return { status: "move_to_invalido" };
          destino = otra.id;
        }
        const articulos = scoped(item.organizationId, input.organizationId, eq(item.categoryId, fila.id));
        // Las reasignaciones de familias y categorías pueden tocar los mismos artículos.
        await tx.select({ id: item.id }).from(item).where(articulos)
          .orderBy(sql`${item.id} collate "C"`).for("no key update");
        const movidos = await tx.update(item).set({ categoryId: destino, updatedAt: new Date() })
          .where(articulos)
          .returning({ id: item.id });
        moved = movidos.length;
      }
      await tx.delete(cat).where(scoped(cat.organizationId, input.organizationId, eq(cat.id, fila.id)));
      await dejar(tx, actor, input.organizationId, "categoria.eliminada", "categoria", fila.id);
      return { status: "ok", moved };
    });
  } catch (error) {
    if (codigoDeError(error) === "23503") return { status: "conflicto" };
    throw error;
  }
}

export type ValidarCategoriaResultado = "ok" | "categoria_invalida" | "categoria_inactiva";

/**
 * Valida la categoría que se asigna a un artículo: de esta organización
 * (si no, `categoria_invalida`) y activa, salvo que ya sea la actual del
 * artículo (`categoria_inactiva`). `null` (quitar) siempre vale.
 */
export async function validarCategoriaDeArticulo(input: {
  organizationId: string; categoryId: string | null | undefined; itemId?: string;
}): Promise<ValidarCategoriaResultado> {
  if (input.categoryId === null || input.categoryId === undefined) return "ok";
  const cat = schema.inventoryCategory;
  const db = getDb();
  const [fila] = await db.select({ id: cat.id, active: cat.active }).from(cat)
    .where(scoped(cat.organizationId, input.organizationId, eq(cat.id, input.categoryId))).limit(1);
  if (!fila) return "categoria_invalida";
  if (fila.active) return "ok";
  if (input.itemId) {
    const [actual] = await db.select({ categoryId: schema.inventoryItem.categoryId }).from(schema.inventoryItem).where(scoped(
      schema.inventoryItem.organizationId, input.organizationId,
      eq(schema.inventoryItem.id, input.itemId), eq(schema.inventoryItem.categoryId, fila.id)
    )).limit(1);
    if (actual) return "ok";
  }
  return "categoria_inactiva";
}

/** ¿El error es la FK de `category_id` (categoría borrada en carrera)? */
export function esFkDeCategoria(error: unknown): boolean {
  return codigoDeError(error) === "23503";
}
