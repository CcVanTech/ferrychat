import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { claveNombre, puedeColgar, type Familia } from "@/lib/familias";

const t = schema.inventoryFamily;

export async function listarFamilias(organizationId: string): Promise<Familia[]> {
  return getDb()
    .select({ id: t.id, name: t.name, parentId: t.parentId, position: t.position })
    .from(t)
    .where(scoped(t.organizationId, organizationId));
}

export type ResultadoFamilia = "ok" | "existe" | "no_existe" | "nivel_invalido";

const repetida = (lista: Familia[], id: string | null, name: string, parentId: string | null) =>
  lista.some((f) => f.id !== id && f.parentId === parentId && claveNombre(f.name) === claveNombre(name));

export async function crearFamilia(organizationId: string, name: string, parentId: string | null): Promise<ResultadoFamilia> {
  const lista = await listarFamilias(organizationId);
  if (!puedeColgar(lista, null, parentId)) return "nivel_invalido";
  if (repetida(lista, null, name, parentId)) return "existe";
  await getDb().insert(t).values({
    id: newId("inventoryFamily"), organizationId, parentId,
    name: name.trim(), position: lista.filter((f) => f.parentId === parentId).length,
  });
  return "ok";
}

export async function editarFamilia(
  organizationId: string, id: string, name: string, parentId: string | null
): Promise<ResultadoFamilia> {
  const lista = await listarFamilias(organizationId);
  const actual = lista.find((f) => f.id === id);
  if (!actual) return "no_existe";
  // Una familia sigue siendo familia y una subfamilia solo cambia de madre.
  if (Boolean(actual.parentId) !== Boolean(parentId) || !puedeColgar(lista, id, parentId)) return "nivel_invalido";
  if (repetida(lista, id, name, parentId)) return "existe";
  await getDb().update(t).set({ name: name.trim(), parentId })
    .where(scoped(t.organizationId, organizationId, eq(t.id, id)));
  return "ok";
}

/**
 * Elimina una familia (con sus subfamilias) o una subfamilia. Los productos NO
 * se borran: pasan a `destino`, o a la familia madre si se quita una subfamilia.
 */
export async function eliminarFamilia(
  organizationId: string, id: string, destino: string | null
): Promise<ResultadoFamilia> {
  const lista = await listarFamilias(organizationId);
  const actual = lista.find((f) => f.id === id);
  if (!actual) return "no_existe";
  const fuera = [id, ...lista.filter((f) => f.parentId === id).map((f) => f.id)];
  const nuevo = actual.parentId ?? destino;
  if (nuevo && (fuera.includes(nuevo) || !lista.some((f) => f.id === nuevo))) return "nivel_invalido";
  const item = schema.inventoryItem;
  await getDb().transaction(async (tx) => {
    await tx.update(item).set({ familyId: nuevo, updatedAt: new Date() })
      .where(scoped(item.organizationId, organizationId, inArray(item.familyId, fuera)));
    await tx.delete(t).where(scoped(t.organizationId, organizationId, inArray(t.id, fuera)));
  });
  return "ok";
}

/** ¿La familia elegida para un producto es de este negocio? */
export async function familiaValida(organizationId: string, familyId: string | null | undefined) {
  if (!familyId) return true;
  return (await listarFamilias(organizationId)).some((f) => f.id === familyId);
}
