/** Familias y subfamilias del inventario (dos niveles). Puro. */
export type Familia = { id: string; name: string; parentId: string | null; position: number };

export const claveNombre = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();

export type NodoFamilia = Familia & { hijas: Familia[] };

export function arbolDeFamilias(familias: readonly Familia[]): NodoFamilia[] {
  const orden = (a: Familia, b: Familia) => a.position - b.position || a.name.localeCompare(b.name, "es");
  return familias
    .filter((f) => !f.parentId)
    .sort(orden)
    .map((f) => ({ ...f, hijas: familias.filter((h) => h.parentId === f.id).sort(orden) }));
}

/** Productos de una familia: los suyos más los de sus subfamilias. */
export function contarEnFamilia(
  familias: readonly Familia[], items: ReadonlyArray<{ familyId?: string | null }>, id: string
): number {
  const ids = new Set([id, ...familias.filter((f) => f.parentId === id).map((f) => f.id)]);
  return items.filter((i) => i.familyId && ids.has(i.familyId)).length;
}

/** "Pintura › Interior", "Pintura" o "—". */
export function rutaDeFamilia(familias: readonly Familia[], id: string | null | undefined): string {
  const f = familias.find((x) => x.id === id);
  if (!f) return "—";
  const madre = familias.find((x) => x.id === f.parentId);
  return madre ? `${madre.name} › ${f.name}` : f.name;
}

/** La familia (nivel 1) a la que pertenece; `null` si no tiene. */
export function familiaDe(familias: readonly Familia[], id: string | null | undefined): string | null {
  const f = familias.find((x) => x.id === id);
  return f ? (f.parentId ?? f.id) : null;
}

/** ¿Se puede colgar `id` de `parentId`? Solo dos niveles y nunca de sí misma. */
export function puedeColgar(familias: readonly Familia[], id: string | null, parentId: string | null): boolean {
  if (!parentId) return true;
  const madre = familias.find((f) => f.id === parentId);
  if (!madre || madre.parentId || parentId === id) return false;
  return !(id && familias.some((f) => f.parentId === id));
}
