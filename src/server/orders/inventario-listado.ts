import { DEFAULT_CURRENCY } from "@/lib/money";
import {
  and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, notInArray, or, sql,
  type SQL, type SQLWrapper,
} from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { condicionesDeBusqueda } from "@/server/orders/listado";
import { paginaEfectiva, totalDePaginas } from "@/lib/movimientos-pagina";
import { conteosDeIvaVacios, filtroIvaDe, type ConteosInventario, type FiltroIva } from "@/lib/inventario-filtros";
import { TARIFAS_FIJAS } from "@/lib/inventario-iva";
import type {
  Direccion,
} from "@/lib/orden-listado";
import type {
  FiltrosInventarioServidor, OrdenDeInventario,
} from "@/lib/inventario-listado";

/**
 * 108 — Listado de Inventario en servidor: filtros, facetas, totales, orden
 * estable y página. El corte `created_at <= corte` deja fijo el conjunto de la
 * consulta al navegar; las altas posteriores no entran hasta renovar la
 * referencia. Mismo alcance que la pantalla: solo la organización.
 */

const item = schema.inventoryItem;
const cat = schema.inventoryCategory;
const familia = schema.inventoryFamily;

export type FilaInventario = {
  item: typeof item.$inferSelect;
  categoria: { id: string; name: string; icon: string | null; active: boolean } | null;
};

type FacetaOmitida = "disponibilidad" | "estado" | "iva" | "categoria";

async function idsDeRama(organizationId: string, familiaId: string | undefined): Promise<string[]> {
  if (!familiaId || familiaId === "sin") return [];
  const filas = await getDb().select({ id: familia.id, parentId: familia.parentId })
    .from(familia).where(scoped(familia.organizationId, organizationId));
  const hijos = new Map<string | null, string[]>();
  for (const f of filas) {
    const lista = hijos.get(f.parentId) ?? [];
    lista.push(f.id);
    hijos.set(f.parentId, lista);
  }
  const vistos = new Set<string>();
  const pila = [familiaId];
  while (pila.length > 0) {
    const id = pila.pop()!;
    if (vistos.has(id)) continue;
    vistos.add(id);
    for (const hijo of hijos.get(id) ?? []) pila.push(hijo);
  }
  return [...vistos];
}

function condicionDisponibilidad(valores: ReadonlyArray<"normal" | "bajo" | "agotado">): SQL | undefined {
  const partes: SQL[] = [];
  for (const v of valores) {
    if (v === "agotado") partes.push(lte(item.stock, 0));
    if (v === "bajo") partes.push(and(gt(item.stock, 0), lte(item.stock, item.minimumStock))!);
    if (v === "normal") partes.push(gt(item.stock, item.minimumStock));
  }
  return partes.length > 0 ? or(...partes) : undefined;
}

/** Gemela SQL de `filtroIvaDe`. */
function condicionDeTarifa(valor: FiltroIva): SQL {
  if (valor === "sin") return isNull(item.taxRateBps);
  if (valor === "otro") return and(isNotNull(item.taxRateBps), notInArray(item.taxRateBps, [...TARIFAS_FIJAS]))!;
  return eq(item.taxRateBps, Number(valor));
}

function condicionIva(valores: readonly FiltroIva[]): SQL | undefined {
  return valores.length > 0 ? or(...valores.map(condicionDeTarifa)) : undefined;
}

function condicionesPropias(
  organizationId: string,
  filtros: FiltrosInventarioServidor,
  ramaIds: readonly string[],
  omitir?: FacetaOmitida
): SQL[] {
  const condiciones: SQL[] = [];
  if (filtros.q) {
    const texto = sql`${item.sku} || ' ' || ${item.name}`;
    condiciones.push(...condicionesDeBusqueda(texto, filtros.q));
  }
  if (omitir !== "disponibilidad" && filtros.disponibilidad?.length) {
    const c = condicionDisponibilidad(filtros.disponibilidad);
    if (c) condiciones.push(c);
  }
  if (omitir !== "estado" && filtros.estado && filtros.estado !== "todos") {
    condiciones.push(eq(item.active, filtros.estado === "activos"));
  }
  if (omitir !== "iva" && filtros.iva?.length) {
    const c = condicionIva(filtros.iva);
    if (c) condiciones.push(c);
  }
  if (filtros.precioMin !== undefined) condiciones.push(gte(item.priceMinor, filtros.precioMin));
  if (filtros.precioMax !== undefined) condiciones.push(lte(item.priceMinor, filtros.precioMax));
  if (filtros.desde) condiciones.push(gte(item.updatedAt, filtros.desde));
  if (filtros.hasta) condiciones.push(lt(item.updatedAt, filtros.hasta));
  if (filtros.reposicion) condiciones.push(eq(item.restockDate, filtros.reposicion));
  if (filtros.perdida) condiciones.push(and(isNotNull(item.costMinor), lt(item.priceMinor, item.costMinor))!);
  if (filtros.familia) {
    if (filtros.familia === "sin") condiciones.push(isNull(item.familyId));
    else {
      const ids = [...new Set([filtros.familia, ...ramaIds])];
      condiciones.push(inArray(item.familyId, ids));
    }
  }
  if (omitir !== "categoria" && (filtros.categorias?.length || filtros.sinCategoria)) {
    const partes: SQL[] = [];
    if (filtros.categorias?.length) partes.push(inArray(item.categoryId, filtros.categorias));
    if (filtros.sinCategoria) partes.push(isNull(item.categoryId));
    condiciones.push(or(...partes)!);
  }
  return condiciones;
}

function condicionesBase(corte?: string): SQL[] {
  return corte ? [sql`${item.createdAt} <= ${corte}::timestamp`] : [];
}

export function hayFiltrosInventario(filtros: FiltrosInventarioServidor): boolean {
  return Boolean(
    filtros.q || filtros.disponibilidad?.length || (filtros.estado && filtros.estado !== "todos") ||
    filtros.iva?.length || filtros.precioMin !== undefined || filtros.precioMax !== undefined ||
    filtros.desde || filtros.hasta || filtros.reposicion || filtros.categorias?.length ||
    filtros.sinCategoria || filtros.familia || filtros.perdida
  );
}

async function contar(
  organizationId: string,
  filtros: FiltrosInventarioServidor,
  ramaIds: readonly string[],
  corte: string | undefined,
  soloBase: boolean,
  omitir?: FacetaOmitida
): Promise<number> {
  const propias = soloBase ? [] : condicionesPropias(organizationId, filtros, ramaIds, omitir);
  const [fila] = await getDb().select({ n: count() }).from(item)
    .where(scoped(item.organizationId, organizationId, ...condicionesBase(corte), ...propias));
  return Number(fila?.n ?? 0);
}

async function contarFacetas(
  organizationId: string,
  filtros: FiltrosInventarioServidor,
  ramaIds: readonly string[],
  corte?: string
): Promise<ConteosInventario> {
  const db = getDb();
  const base = condicionesBase(corte);
  const where = (omitir: FacetaOmitida) => scoped(
    item.organizationId, organizationId, ...base, ...condicionesPropias(organizationId, filtros, ramaIds, omitir)
  );

  const [disp] = await db.select({
    normal: sql<number>`count(*) filter (where ${item.stock} > ${item.minimumStock})::int`,
    bajo: sql<number>`count(*) filter (where ${item.stock} > 0 and ${item.stock} <= ${item.minimumStock})::int`,
    agotado: sql<number>`count(*) filter (where ${item.stock} <= 0)::int`,
  }).from(item).where(where("disponibilidad"));

  const [est] = await db.select({
    activos: sql<number>`count(*) filter (where ${item.active})::int`,
    inactivos: sql<number>`count(*) filter (where not ${item.active})::int`,
    todos: sql<number>`count(*)::int`,
  }).from(item).where(where("estado"));

  const tarifas = await db.select({
    taxRateBps: item.taxRateBps,
    n: sql<number>`count(*)::int`,
  }).from(item).where(where("iva")).groupBy(item.taxRateBps);
  const iva = conteosDeIvaVacios();
  for (const fila of tarifas) iva[filtroIvaDe(fila)] += Number(fila.n);

  const categorias = await db.select({
    categoryId: item.categoryId,
    n: sql<number>`count(*)::int`,
  }).from(item).where(where("categoria")).groupBy(item.categoryId);

  const mapaCategorias: Record<string, number> = {};
  let sinCategoria = 0;
  for (const fila of categorias) {
    if (fila.categoryId) mapaCategorias[fila.categoryId] = Number(fila.n);
    else sinCategoria = Number(fila.n);
  }

  return {
    disponibilidad: {
      normal: Number(disp?.normal ?? 0),
      bajo: Number(disp?.bajo ?? 0),
      agotado: Number(disp?.agotado ?? 0),
    },
    estado: {
      activos: Number(est?.activos ?? 0),
      inactivos: Number(est?.inactivos ?? 0),
      todos: Number(est?.todos ?? 0),
    },
    iva,
    categoria: mapaCategorias,
    sinCategoria,
  };
}

function expresionOrden(
  organizationId: string,
  orden: OrdenDeInventario,
  ahora: Date,
  currency: string
): SQLWrapper {
  switch (orden) {
    case "nombre":
    case "producto":
      return sql`lower(${item.name})`;
    case "sku":
      return sql`lower(${item.sku})`;
    case "categoria":
      return sql`lower(coalesce(${cat.name}, ''))`;
    case "promo": {
      const fecha = ahora.toISOString().slice(0, 10);
      return sql`coalesce((
        select string_agg(p.code, ',' order by p.code)
        from promo_code p
        where p.organization_id = ${item.organizationId}
          and p.active = true
          and (p.valid_from is null or p.valid_from <= ${fecha}::date)
          and (p.valid_to is null or p.valid_to >= ${fecha}::date)
          and (p.max_uses is null or p.max_uses > (
            select count(*) from promo_redemption r
            where r.promo_id = p.id and r.status = 'activo'
          ))
          and (p.kind <> 'fixed' or p.currency = ${currency})
          and (p.applies_to_all
            or exists (
              select 1 from promo_code_item pi
              where pi.promo_id = p.id and pi.inventory_item_id = ${item.id}
            )
            or exists (
              select 1 from promo_code_family pf
              where pf.promo_id = p.id and pf.family_id = ${item.familyId}
            ))
      ), '')`;
    }
    case "existencia":
      return item.stock;
    case "minimo":
      return item.minimumStock;
    case "estado":
      return sql`case when ${item.stock} <= 0 then 0 when ${item.stock} <= ${item.minimumStock} then 1 else 2 end`;
    case "precio":
      return item.priceMinor;
    case "precioConIva":
      return sql`${item.priceMinor} + ((${item.priceMinor} * coalesce(${item.taxRateBps}, 0) + 5000) / 10000)`;
    case "iva":
      return sql`coalesce(${item.taxRateBps}, -1)`;
    case "actualizado":
      return item.updatedAt;
    default:
      return sql`lower(${item.name})`;
  }
}

function ordenDeInventario(
  organizationId: string,
  orden: OrdenDeInventario,
  dir: Direccion,
  ahora: Date,
  currency: string
): SQL[] {
  const sentido = (expr: SQLWrapper) => (dir === "desc" ? desc(expr) : asc(expr));
  const principal = expresionOrden(organizationId, orden, ahora, currency);
  // El id desempata siempre: una página nunca se mueve por empates.
  const desempate = ["nombre", "producto", "existencia", "precio"].includes(orden)
    ? [asc(sql`lower(${item.name})`), asc(item.id)]
    : [asc(item.id)];
  return [sentido(principal), ...(orden === "actualizado" ? [asc(item.id)] : desempate)];
}

export async function listarInventarioPagina({
  organizationId,
  limite,
  pagina,
  filtros,
  corte,
  orden = "nombre",
  dir = "asc",
  ahora = new Date(),
  currency = DEFAULT_CURRENCY,
}: {
  organizationId: string;
  limite: number;
  pagina: number;
  filtros: FiltrosInventarioServidor;
  corte: string;
  orden?: OrdenDeInventario;
  dir?: Direccion;
  ahora?: Date;
  currency?: string;
}): Promise<{
  filas: FilaInventario[];
  total: number;
  totalGeneral: number;
  pagina: number;
  paginas: number;
  desde: number;
  hasta: number;
  facetas: ConteosInventario;
}> {
  const ramaIds = await idsDeRama(organizationId, filtros.familia);
  const total = await contar(organizationId, filtros, ramaIds, corte, false);
  const totalGeneral = hayFiltrosInventario(filtros)
    ? await contar(organizationId, filtros, ramaIds, corte, true)
    : total;
  const facetas = await contarFacetas(organizationId, filtros, ramaIds, corte);
  const paginaServida = paginaEfectiva(pagina, total, limite);
  const paginas = totalDePaginas(total, limite);
  if (total === 0) {
    return { filas: [], total: 0, totalGeneral, pagina: 1, paginas: 1, desde: 0, hasta: 0, facetas };
  }
  const desdeIdx = (paginaServida - 1) * limite;
  const filas = await getDb().select({
    item,
    categoria: { id: cat.id, name: cat.name, icon: cat.icon, active: cat.active },
  }).from(item)
    .leftJoin(cat, and(eq(cat.id, item.categoryId), eq(cat.organizationId, item.organizationId)))
    .where(scoped(
      item.organizationId, organizationId, ...condicionesBase(corte),
      ...condicionesPropias(organizationId, filtros, ramaIds)
    ))
    .orderBy(...ordenDeInventario(organizationId, orden, dir, ahora, currency))
    .limit(limite)
    .offset(desdeIdx);
  return {
    filas: filas.map((f) => ({ item: f.item, categoria: f.categoria?.id ? f.categoria : null })),
    total,
    totalGeneral,
    pagina: paginaServida,
    paginas,
    desde: desdeIdx + 1,
    hasta: desdeIdx + filas.length,
    facetas,
  };
}

/** Compatibilidad: sin parámetros de página devuelve el catálogo filtrado completo. */
export async function listarInventarioCompleto({
  organizationId,
  filtros = {},
  orden = "nombre",
  dir = "asc",
  ahora = new Date(),
  currency = DEFAULT_CURRENCY,
}: {
  organizationId: string;
  filtros?: FiltrosInventarioServidor;
  orden?: OrdenDeInventario;
  dir?: Direccion;
  ahora?: Date;
  currency?: string;
}): Promise<FilaInventario[]> {
  const ramaIds = await idsDeRama(organizationId, filtros.familia);
  const filas = await getDb().select({
    item,
    categoria: { id: cat.id, name: cat.name, icon: cat.icon, active: cat.active },
  }).from(item)
    .leftJoin(cat, and(eq(cat.id, item.categoryId), eq(cat.organizationId, item.organizationId)))
    .where(scoped(
      item.organizationId, organizationId, ...condicionesPropias(organizationId, filtros, ramaIds)
    ))
    .orderBy(...ordenDeInventario(organizationId, orden, dir, ahora, currency));
  return filas.map((f) => ({ item: f.item, categoria: f.categoria?.id ? f.categoria : null }));
}
