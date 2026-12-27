import type { ActorAuditoria } from "@/server/permisos/auditoria";
import { dejar } from "@/server/actividad/constancia";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { indexarFamilias } from "@/lib/familias";

type Db = ReturnType<typeof getDb>;
type Transaccion = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type NombreFamilia = { name: string; nameKey: string };
type ConteoRama = { itemCount: number; familyCount: number };

const t = schema.inventoryFamily;
const item = schema.inventoryItem;
const campos = { id: t.id, name: t.name, parentId: t.parentId, icon: t.icon };

/** Primera operación de la transacción: las lecturas posteriores ven al último escritor. */
export async function bloquearFamilias(tx: Transaccion, organizationId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`inventario:familias:${organizationId}`}, 0))`);
}

export class FamiliaInvalidaError extends Error {
  constructor() { super("La familia no existe"); }
}

export async function validarAsignacionFamilia(tx: Transaccion, organizationId: string, familyId: string | null) {
  if (familyId === null) return;
  const [familia] = await tx.select({ id: t.id }).from(t)
    .where(scoped(t.organizationId, organizationId, eq(t.id, familyId))).limit(1);
  if (!familia) throw new FamiliaInvalidaError();
}

export async function listarFamilias(organizationId: string) {
  const familias = await getDb().select({ ...campos, itemCount: sql<number>`count(${item.id})::int` }).from(t)
    .leftJoin(item, and(eq(item.organizationId, t.organizationId), eq(item.familyId, t.id)))
    .where(scoped(t.organizationId, organizationId)).groupBy(t.id);
  return indexarFamilias(familias).filas().map(({ familia }) => familia);
}

function leerArbol(tx: Transaccion, organizationId: string) {
  return tx.select({ ...campos, nameKey: t.nameKey }).from(t).where(scoped(t.organizationId, organizationId));
}

export function guardarFamilia(input: {
  organizationId: string; parentId?: string | null; icon?: string | null;
} & ({ id?: never; nombre: NombreFamilia } | { id: string; nombre?: NombreFamilia }), actor?: ActorAuditoria) {
  const { organizationId, id } = input;
  return getDb().transaction(async (tx) => {
    await bloquearFamilias(tx, organizationId);
    const indice = indexarFamilias(await leerArbol(tx, organizationId));
    const actual = id === undefined ? undefined : indice.porId.get(id);
    if (id !== undefined && !actual) return { status: "not_found" } as const;
    const nombre = input.nombre ?? actual;
    if (!nombre) throw new Error("Una familia nueva requiere nombre");
    const parentId = input.parentId === undefined ? actual?.parentId ?? null : input.parentId;
    if (parentId !== null) {
      if (!indice.porId.has(parentId)) return { status: "padre_invalido" } as const;
      const ruta = indice.ruta(parentId);
      if (ruta.length === 0 || ruta.some((f) => f.id === id)) return { status: "ciclo" } as const;
    }
    if (indice.hijos(parentId).some((f) => f.id !== id && f.nameKey === nombre.nameKey)) {
      return { status: "existe" } as const;
    }
    // 096 — `undefined` en PATCH conserva el ícono actual; `null` lo quita.
    const icon = input.icon === undefined ? actual?.icon ?? null : input.icon;
    const datos = { name: nombre.name, nameKey: nombre.nameKey, parentId, icon };
    const [family] = actual
      ? await tx.update(t).set(datos).where(scoped(t.organizationId, organizationId, eq(t.id, actual.id))).returning(campos)
      : await tx.insert(t).values({ ...datos, id: newId("inventoryFamily"), organizationId }).returning(campos);
    if (!family) throw new Error("No se guardó la familia");
    await dejar(tx, actor, organizationId, actual ? "familia.editada" : "familia.creada", "familia", family.id);
    return { status: "ok", family } as const;
  });
}

export function eliminarFamilia(input: { organizationId: string; id: string; moveTo: string | null } & ConteoRama, actor?: ActorAuditoria) {
  const { organizationId, id, moveTo } = input;
  return getDb().transaction(async (tx) => {
    await bloquearFamilias(tx, organizationId);
    const indice = indexarFamilias(await leerArbol(tx, organizationId));
    const rama = indice.rama(id);
    if (!rama.size) return { status: "not_found" } as const;
    if (moveTo !== null && (rama.has(moveTo) || !indice.ruta(moveTo).length)) {
      return { status: "destino_invalido" } as const;
    }
    // Un único parámetro: el tamaño de una rama no consume un parámetro SQL por nodo.
    const ids = sql`(select jsonb_array_elements_text(${JSON.stringify([...rama])}::jsonb))`;
    const articulos = scoped(item.organizationId, organizationId, inArray(item.familyId, ids));
    // El mismo orden de bloqueo que confirmación de pedidos e importación.
    const afectados = await tx.select({ id: item.id }).from(item).where(articulos)
      .orderBy(sql`${item.id} collate "C"`).for("no key update");
    if (input.itemCount !== afectados.length || input.familyCount !== rama.size) {
      return { status: "conteo_cambio", itemCount: afectados.length, familyCount: rama.size } as const;
    }
    if (afectados.length) await tx.update(item).set({ familyId: moveTo, updatedAt: new Date() }).where(articulos);
    await tx.delete(t).where(scoped(t.organizationId, organizationId, inArray(t.id, ids)));
    await dejar(tx, actor, organizationId, "familia.eliminada", "familia", id);
    return { status: "ok", moved: afectados.length } as const;
  });
}
