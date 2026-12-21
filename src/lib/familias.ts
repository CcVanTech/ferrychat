import { normalizarNombreCategoria } from "@/lib/inventario-categorias";

export type Familia = { id: string; name: string; parentId: string | null; icon?: string | null };
export type FamiliaDto = Familia & { itemCount: number };

export const SIN_FAMILIA = "Sin familia";

/** Índices y recorridos iterativos; los datos corruptos no bloquean la UI. */
export function indexarFamilias<T extends Familia>(familias: readonly T[]) {
  const ordenadas = familias.map((f) => ({ f, clave: normalizarNombreCategoria(f.name) }))
    .sort((a, b) => a.clave.localeCompare(b.clave, "es") || a.f.id.localeCompare(b.f.id));
  const porId = new Map<string, T>();
  const porPadre = new Map<string | null, T[]>();
  for (const { f } of ordenadas) {
    if (porId.has(f.id)) continue;
    porId.set(f.id, f);
    const hermanas = porPadre.get(f.parentId) ?? [];
    hermanas.push(f);
    porPadre.set(f.parentId, hermanas);
  }

  const hijos = (id: string | null): readonly T[] => porPadre.get(id) ?? [];
  function recorrer(raices: readonly T[], cerradas: ReadonlySet<string> = new Set()) {
    const pila = [...raices].reverse().map((familia) => ({ familia, nivel: 0 }));
    const vistos = new Set<string>();
    const filas: { familia: T; nivel: number }[] = [];
    while (pila.length > 0) {
      const fila = pila.pop()!;
      const { familia, nivel } = fila;
      if (vistos.has(familia.id)) continue;
      vistos.add(familia.id);
      filas.push(fila);
      if (cerradas.has(familia.id)) continue;
      const ramas = hijos(familia.id);
      for (let i = ramas.length - 1; i >= 0; i--) pila.push({ familia: ramas[i]!, nivel: nivel + 1 });
    }
    return filas;
  }

  function rama(id: string) {
    const f = porId.get(id);
    return new Set(f ? recorrer([f]).map(({ familia }) => familia.id) : []);
  }

  function ruta(id: string | null | undefined): T[] {
    const vistos = new Set<string>();
    const cadena: T[] = [];
    let actual = id;
    while (actual != null) {
      const f = porId.get(actual);
      if (!f || vistos.has(actual)) return [];
      vistos.add(actual);
      cadena.push(f);
      actual = f.parentId;
    }
    return cadena.reverse();
  }

  return {
    porId, hijos, rama, ruta,
    filas: (cerradas?: ReadonlySet<string>) => recorrer(hijos(null), cerradas),
    nombreRuta: (id: string | null | undefined) => ruta(id).map((f) => f.name).join(" › "),
  };
}

export type IndiceFamilias<T extends Familia = Familia> = ReturnType<typeof indexarFamilias<T>>;

/** Una pasada postorden: cada artículo contribuye una sola vez a cada ancestro. */
export function contarRamas(indice: IndiceFamilias<FamiliaDto>) {
  const conteos = new Map<string, { itemCount: number; familyCount: number }>();
  for (const { familia } of indice.filas().reverse()) {
    const total = conteos.get(familia.id) ?? { itemCount: 0, familyCount: 0 };
    total.itemCount += familia.itemCount;
    total.familyCount++;
    conteos.set(familia.id, total);
    if (familia.parentId === null) continue;
    const padre = conteos.get(familia.parentId) ?? { itemCount: 0, familyCount: 0 };
    padre.itemCount += total.itemCount;
    padre.familyCount += total.familyCount;
    conteos.set(familia.parentId, padre);
  }
  return conteos;
}
