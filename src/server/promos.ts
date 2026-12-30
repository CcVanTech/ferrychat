import type { ActorAuditoria } from "@/server/permisos/auditoria";
import { dejar, type Escritura } from "@/server/actividad/constancia";
import { asc, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { isCurrency } from "@/lib/money";
import {
  codigoPromoValido, normalizarCodigo, familiasCubiertas, type PromoDto, type PromoParaCotizar,
} from "@/lib/promos";
import { estadoDeVentana, zonaHorariaValida } from "@/lib/promos-fechas";
import { esFechaValida } from "@/lib/pedidos-entrega";
import { bloquearFamilias } from "@/server/orders/familias";
import type { PromoEntrada, PromoPatch } from "@/server/promos-http";

const p = schema.promoCode;
const pi = schema.promoCodeItem;
const pf = schema.promoCodeFamily;
const pc = schema.promoCodeCategory;
const pei = schema.promoCodeExclusionItem;
const pef = schema.promoCodeExclusionFamily;
const pec = schema.promoCodeExclusionCategory;
const canje = schema.promoRedemption;
const award = schema.promoAward;

type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Lector = ReturnType<typeof getDb> | Transaccion;

export type ResultadoAdminPromo =
  | { ok: true; promo: PromoDto }
  | { ok: false; status: number; code: string; message: string };

function mensaje(code: string): { status: number; code: string; message: string } {
  switch (code) {
    case "no_encontrado": return { status: 404, code: "not_found", message: "El código no existe en este negocio" };
    case "codigo_existe": return { status: 409, code, message: "Ya existe un código con ese nombre en este negocio" };
    case "codigo_inmutable": return { status: 409, code, message: "No se puede cambiar el código después de tener canjes: crea uno nuevo y pausa este" };
    case "cupo_menor_usos": return { status: 409, code, message: "El cupo no puede quedar por debajo de los usos activos" };
    case "seleccion_invalida": return { status: 422, code, message: "Algún producto o familia seleccionada no existe en este negocio" };
    case "con_historial": return { status: 409, code, message: "El código tiene canjes históricos: pausa el código en vez de eliminarlo" };
    case "fechas_invalidas": return { status: 422, code, message: "La vigencia no puede terminar antes de empezar" };
    case "fechas_obligatorias": return { status: 422, code, message: "Las promociones nuevas exigen fecha de inicio y de fin" };
    case "zona_invalida": return { status: 422, code, message: "La zona horaria no es IANA válida" };
    default: return { status: 422, code: "datos_invalidos", message: "Los datos del código no son válidos" };
  }
}

function filaADto(
  fila: typeof p.$inferSelect,
  items: string[],
  familyIds: string[],
  uses: number,
  hasHistory: boolean,
  extra: {
    categoryIds?: string[];
    exclusionItemIds?: string[];
    exclusionFamilyIds?: string[];
    exclusionCategoryIds?: string[];
  } = {},
): PromoDto {
  return {
    id: fila.id,
    code: fila.code,
    description: fila.description,
    network: fila.network,
    kind: fila.kind,
    percentBps: fila.kind === "percent" ? fila.percentBps : null,
    fixedValueMinor: fila.kind === "fixed" ? fila.fixedValueMinor : null,
    currency: fila.kind === "fixed" ? fila.currency : null,
    appliesToAll: fila.appliesToAll,
    itemIds: items,
    familyIds,
    categoryIds: extra.categoryIds ?? [],
    exclusionItemIds: extra.exclusionItemIds ?? [],
    exclusionFamilyIds: extra.exclusionFamilyIds ?? [],
    exclusionCategoryIds: extra.exclusionCategoryIds ?? [],
    origin: fila.origin,
    fixedScope: fila.fixedScope,
    perCustomerLimit: fila.perCustomerLimit,
    minimumEligibleMinor: fila.minimumEligibleMinor,
    active: fila.active,
    validFrom: fila.validFrom,
    validTo: fila.validTo,
    timeZone: fila.timeZone,
    maxUses: fila.maxUses,
    uses,
    hasHistory,
    createdAt: fila.createdAt.toISOString(),
    updatedAt: fila.updatedAt.toISOString(),
  };
}

async function conteosDeCanjes(db: Lector, organizationId: string) {
  const [activos, historial, activosAward, historialAward] = await Promise.all([
    db.select({ promoId: canje.promoId, n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId, eq(canje.status, "activo")))
      .groupBy(canje.promoId),
    db.select({ promoId: canje.promoId, n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId))
      .groupBy(canje.promoId),
    db.select({ promoId: award.promoId, n: sql<number>`count(*)::int` }).from(award)
      .where(scoped(award.organizationId, organizationId, eq(award.status, "activo")))
      .groupBy(award.promoId),
    db.select({ promoId: award.promoId, n: sql<number>`count(*)::int` }).from(award)
      .where(scoped(award.organizationId, organizationId))
      .groupBy(award.promoId),
  ]);
  const activosMap = new Map<string, number>();
  const historialMap = new Map<string, number>();
  for (const f of [...activos, ...activosAward]) {
    activosMap.set(f.promoId, (activosMap.get(f.promoId) ?? 0) + f.n);
  }
  for (const f of [...historial, ...historialAward]) {
    historialMap.set(f.promoId, (historialMap.get(f.promoId) ?? 0) + f.n);
  }
  return { activos: activosMap, historial: historialMap };
}

async function seleccionesDePromos(db: Lector, organizationId: string) {
  const [items, familias, categorias, exItems, exFamilias, exCategorias] = await Promise.all([
    db.select({ promoId: pi.promoId, itemId: pi.inventoryItemId }).from(pi)
      .where(scoped(pi.organizationId, organizationId)),
    db.select({ promoId: pf.promoId, familyId: pf.familyId }).from(pf)
      .where(scoped(pf.organizationId, organizationId)),
    db.select({ promoId: pc.promoId, categoryId: pc.categoryId }).from(pc)
      .where(scoped(pc.organizationId, organizationId)),
    db.select({ promoId: pei.promoId, itemId: pei.inventoryItemId }).from(pei)
      .where(scoped(pei.organizationId, organizationId)),
    db.select({ promoId: pef.promoId, familyId: pef.familyId }).from(pef)
      .where(scoped(pef.organizationId, organizationId)),
    db.select({ promoId: pec.promoId, categoryId: pec.categoryId }).from(pec)
      .where(scoped(pec.organizationId, organizationId)),
  ]);
  const itemsPor = new Map<string, string[]>();
  const familiasPor = new Map<string, string[]>();
  const categoriasPor = new Map<string, string[]>();
  const exItemsPor = new Map<string, string[]>();
  const exFamiliasPor = new Map<string, string[]>();
  const exCategoriasPor = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, promoId: string, value: string) => {
    const lista = map.get(promoId);
    if (lista) lista.push(value); else map.set(promoId, [value]);
  };
  for (const i of items) add(itemsPor, i.promoId, i.itemId);
  for (const f of familias) add(familiasPor, f.promoId, f.familyId);
  for (const c of categorias) add(categoriasPor, c.promoId, c.categoryId);
  for (const i of exItems) add(exItemsPor, i.promoId, i.itemId);
  for (const f of exFamilias) add(exFamiliasPor, f.promoId, f.familyId);
  for (const c of exCategorias) add(exCategoriasPor, c.promoId, c.categoryId);
  return {
    itemsPor, familiasPor, categoriasPor, exItemsPor, exFamiliasPor, exCategoriasPor,
  };
}

export async function listarPromos(organizationId: string): Promise<PromoDto[]> {
  const db = getDb();
  const [filas, { activos, historial }, sel] = await Promise.all([
    db.select().from(p).where(scoped(p.organizationId, organizationId)).orderBy(asc(p.createdAt), asc(p.id)),
    conteosDeCanjes(db, organizationId),
    seleccionesDePromos(db, organizationId),
  ]);
  return filas.map((fila) => filaADto(
    fila,
    sel.itemsPor.get(fila.id) ?? [],
    sel.familiasPor.get(fila.id) ?? [],
    activos.get(fila.id) ?? 0,
    (historial.get(fila.id) ?? 0) > 0,
    {
      categoryIds: sel.categoriasPor.get(fila.id) ?? [],
      exclusionItemIds: sel.exItemsPor.get(fila.id) ?? [],
      exclusionFamilyIds: sel.exFamiliasPor.get(fila.id) ?? [],
      exclusionCategoryIds: sel.exCategoriasPor.get(fila.id) ?? [],
    },
  ));
}

/** Lee una promoción por id dentro de la transacción; `null` si no es de la organización. */
export async function promoPorId(
  db: Lector, organizationId: string, id: string, bloquear = false,
): Promise<PromoDto | null> {
  const consulta = db.select().from(p).where(scoped(p.organizationId, organizationId, eq(p.id, id))).limit(1);
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  if (!fila) return null;
  const [items, fams, cats, exItems, exFams, exCats, activos, historial] = await Promise.all([
    db.select({ itemId: pi.inventoryItemId }).from(pi).where(scoped(pi.organizationId, organizationId, eq(pi.promoId, id))),
    db.select({ familyId: pf.familyId }).from(pf).where(scoped(pf.organizationId, organizationId, eq(pf.promoId, id))),
    db.select({ categoryId: pc.categoryId }).from(pc).where(scoped(pc.organizationId, organizationId, eq(pc.promoId, id))),
    db.select({ itemId: pei.inventoryItemId }).from(pei).where(scoped(pei.organizationId, organizationId, eq(pei.promoId, id))),
    db.select({ familyId: pef.familyId }).from(pef).where(scoped(pef.organizationId, organizationId, eq(pef.promoId, id))),
    db.select({ categoryId: pec.categoryId }).from(pec).where(scoped(pec.organizationId, organizationId, eq(pec.promoId, id))),
    db.select({ n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId, eq(canje.promoId, id), eq(canje.status, "activo"))),
    db.select({ n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId, eq(canje.promoId, id))),
  ]);
  const [aActive, aHist] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(award)
      .where(scoped(award.organizationId, organizationId, eq(award.promoId, id), eq(award.status, "activo"))),
    db.select({ n: sql<number>`count(*)::int` }).from(award)
      .where(scoped(award.organizationId, organizationId, eq(award.promoId, id))),
  ]);
  return filaADto(
    fila,
    items.map((x) => x.itemId),
    fams.map((x) => x.familyId),
    (activos[0]?.n ?? 0) + (aActive[0]?.n ?? 0),
    (historial[0]?.n ?? 0) + (aHist[0]?.n ?? 0) > 0,
    {
      categoryIds: cats.map((x) => x.categoryId),
      exclusionItemIds: exItems.map((x) => x.itemId),
      exclusionFamilyIds: exFams.map((x) => x.familyId),
      exclusionCategoryIds: exCats.map((x) => x.categoryId),
    },
  );
}

/**
 * Verifica que las selecciones pertenezcan a la organización. Se llama dentro
 * de la transacción; las FK compuestas son la defensa final ante una carrera.
 */
async function validarSelecciones(
  tx: Transaccion,
  organizationId: string,
  itemIds: string[],
  familyIds: string[],
  categoryIds: string[] = [],
  excludeItemIds: string[] = [],
  excludeFamilyIds: string[] = [],
  excludeCategoryIds: string[] = [],
): Promise<"ok" | "seleccion_invalida"> {
  const comprobar = async (
    tabla: typeof schema.inventoryItem | typeof schema.inventoryFamily | typeof schema.inventoryCategory,
    ids: string[],
  ): Promise<boolean> => {
    if (ids.length === 0) return true;
    const filas = await tx.select({ id: tabla.id }).from(tabla)
      .where(scoped(tabla.organizationId, organizationId, inArray(tabla.id, ids)));
    return filas.length === ids.length;
  };
  const ok = await Promise.all([
    comprobar(schema.inventoryItem, [...new Set([...itemIds, ...excludeItemIds])]),
    comprobar(schema.inventoryFamily, [...new Set([...familyIds, ...excludeFamilyIds])]),
    comprobar(schema.inventoryCategory, [...new Set([...categoryIds, ...excludeCategoryIds])]),
  ]);
  return ok.every(Boolean) ? "ok" : "seleccion_invalida";
}

function validarDatos(dto: PromoDto): string | null {
  if (!dto.code || !codigoPromoValido(dto.code) || dto.code !== normalizarCodigo(dto.code)) return "datos_invalidos";
  if (!zonaHorariaValida(dto.timeZone)) return "zona_invalida";
  if (dto.validFrom !== null && !esFechaValida(dto.validFrom)) return "datos_invalidos";
  if (dto.validTo !== null && !esFechaValida(dto.validTo)) return "datos_invalidos";
  if (dto.validFrom !== null && dto.validTo !== null && dto.validFrom > dto.validTo) return "fechas_invalidas";
  if (dto.maxUses !== null && (!Number.isInteger(dto.maxUses) || dto.maxUses < 1)) return "datos_invalidos";
  if (dto.origin !== undefined && dto.origin !== "codigo" && dto.origin !== "automatica") return "datos_invalidos";
  if (dto.fixedScope !== undefined && dto.fixedScope !== null && dto.fixedScope !== "global" && dto.fixedScope !== "linea") return "datos_invalidos";
  if (dto.perCustomerLimit !== undefined && dto.perCustomerLimit !== null && (!Number.isInteger(dto.perCustomerLimit) || dto.perCustomerLimit < 0)) return "datos_invalidos";
  if (dto.minimumEligibleMinor !== undefined && dto.minimumEligibleMinor !== null && (!Number.isSafeInteger(dto.minimumEligibleMinor) || dto.minimumEligibleMinor < 0)) return "datos_invalidos";
  if (dto.kind === "percent") {
    if (!dto.percentBps || !Number.isInteger(dto.percentBps) || dto.percentBps < 1 || dto.percentBps > 10_000) return "datos_invalidos";
    if (dto.fixedValueMinor !== null || dto.currency !== null) return "datos_invalidos";
  } else {
    if (!dto.fixedValueMinor || !Number.isSafeInteger(dto.fixedValueMinor) || dto.fixedValueMinor <= 0) return "datos_invalidos";
    if (!dto.currency || !isCurrency(dto.currency)) return "datos_invalidos";
    if (dto.percentBps !== null) return "datos_invalidos";
    if (dto.fixedScope === null) return "datos_invalidos";
  }
  if (!dto.appliesToAll && dto.itemIds.length === 0 && dto.familyIds.length === 0 && (dto.categoryIds?.length ?? 0) === 0) return "datos_invalidos";
  return null;
}

function normalizarSeleccion(dto: Pick<PromoDto, "appliesToAll">, items: string[], familyIds: string[], categoryIds: string[] = []): {
  itemIds: string[]; familyIds: string[]; categoryIds: string[];
} {
  if (dto.appliesToAll) return { itemIds: [], familyIds: [], categoryIds: [] };
  return {
    itemIds: [...new Set(items)],
    familyIds: [...new Set(familyIds)],
    categoryIds: [...new Set(categoryIds)],
  };
}

async function reemplazarSelecciones(tx: Transaccion, organizationId: string, promoId: string, dto: PromoDto) {
  await tx.delete(pi).where(scoped(pi.organizationId, organizationId, eq(pi.promoId, promoId)));
  await tx.delete(pf).where(scoped(pf.organizationId, organizationId, eq(pf.promoId, promoId)));
  await tx.delete(pc).where(scoped(pc.organizationId, organizationId, eq(pc.promoId, promoId)));
  await tx.delete(pei).where(scoped(pei.organizationId, organizationId, eq(pei.promoId, promoId)));
  await tx.delete(pef).where(scoped(pef.organizationId, organizationId, eq(pef.promoId, promoId)));
  await tx.delete(pec).where(scoped(pec.organizationId, organizationId, eq(pec.promoId, promoId)));
  if (!dto.appliesToAll) {
    if (dto.itemIds.length > 0) {
      await tx.insert(pi).values(dto.itemIds.map((inventoryItemId) => ({
        promoId, organizationId, inventoryItemId,
      })));
    }
    if (dto.familyIds.length > 0) {
      await tx.insert(pf).values(dto.familyIds.map((familyId) => ({
        promoId, organizationId, familyId,
      })));
    }
    if ((dto.categoryIds ?? []).length > 0) {
      await tx.insert(pc).values((dto.categoryIds ?? []).map((categoryId) => ({
        promoId, organizationId, categoryId,
      })));
    }
  }
  if ((dto.exclusionItemIds ?? []).length > 0) {
    await tx.insert(pei).values((dto.exclusionItemIds ?? []).map((inventoryItemId) => ({
      promoId, organizationId, inventoryItemId,
    })));
  }
  if ((dto.exclusionFamilyIds ?? []).length > 0) {
    await tx.insert(pef).values((dto.exclusionFamilyIds ?? []).map((familyId) => ({
      promoId, organizationId, familyId,
    })));
  }
  if ((dto.exclusionCategoryIds ?? []).length > 0) {
    await tx.insert(pec).values((dto.exclusionCategoryIds ?? []).map((categoryId) => ({
      promoId, organizationId, categoryId,
    })));
  }
}

function codigoDeErrorDb(error: unknown): string | undefined {
  return (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
}

type ConfiguracionPromoParaNueva = Pick<
  PromoDto,
  | "origin" | "fixedScope" | "perCustomerLimit" | "minimumEligibleMinor"
  | "categoryIds" | "exclusionItemIds" | "exclusionFamilyIds" | "exclusionCategoryIds"
>;

/** 117 — ¿la promoción usa configuración nueva (no heredada de 094)? */
function usaConfiguracionNueva(d: ConfiguracionPromoParaNueva): boolean {
  return d.origin === "automatica"
    || d.fixedScope === "linea"
    || (d.perCustomerLimit !== undefined && d.perCustomerLimit !== null)
    || (d.minimumEligibleMinor !== undefined && d.minimumEligibleMinor !== null)
    || (d.categoryIds?.length ?? 0) > 0
    || (d.exclusionItemIds?.length ?? 0) > 0
    || (d.exclusionFamilyIds?.length ?? 0) > 0
    || (d.exclusionCategoryIds?.length ?? 0) > 0;
}

function desdeEntrada(d: PromoEntrada): PromoDto {
  const ahora = new Date().toISOString();
  const seleccion = normalizarSeleccion(d, d.itemIds, d.familyIds, d.categoryIds);
  const id = newId("promoCode");
  // Las automáticas no se teclean: su clave es interna y estable, fuera de la UI.
  const code = d.code
    ? normalizarCodigo(d.code)
    : `AUT-${id.replace(/[^a-z0-9]/gi, "").slice(-12).toUpperCase()}`;
  return {
    id,
    code,
    description: d.description?.trim() || null,
    network: d.network?.trim() || null,
    kind: d.kind,
    percentBps: d.kind === "percent" ? (d.percentBps ?? null) : null,
    fixedValueMinor: d.kind === "fixed" ? (d.fixedValueMinor ?? null) : null,
    currency: d.kind === "fixed" ? (d.currency ?? null) : null,
    appliesToAll: d.appliesToAll,
    itemIds: seleccion.itemIds,
    familyIds: seleccion.familyIds,
    categoryIds: seleccion.categoryIds,
    exclusionItemIds: [...new Set(d.excludeItemIds ?? [])],
    exclusionFamilyIds: [...new Set(d.excludeFamilyIds ?? [])],
    exclusionCategoryIds: [...new Set(d.excludeCategoryIds ?? [])],
    origin: d.origin ?? "codigo",
    fixedScope: d.kind === "fixed" ? (d.fixedScope ?? "global") : null,
    perCustomerLimit: d.perCustomerLimit ?? null,
    minimumEligibleMinor: d.minimumEligibleMinor ?? null,
    active: d.active ?? true,
    validFrom: d.validFrom ?? null,
    validTo: d.validTo ?? null,
    timeZone: d.timeZone ?? "UTC",
    maxUses: d.maxUses ?? null,
    uses: 0,
    hasHistory: false,
    createdAt: ahora,
    updatedAt: ahora,
  };
}

export async function crearPromo(
  organizationId: string, actorUserId: string, entrada: PromoEntrada, escritura: Escritura = {},
): Promise<ResultadoAdminPromo> {
  const dto = desdeEntrada(entrada);
  const invalido = validarDatos(dto);
  if (invalido) return { ok: false, ...mensaje(invalido) };
  if (usaConfiguracionNueva(dto) && (!dto.validFrom || !dto.validTo)) {
    return { ok: false, ...mensaje("fechas_obligatorias") };
  }
  try {
    return await getDb().transaction(async (tx): Promise<ResultadoAdminPromo> => {
      await bloquearFamilias(tx, organizationId);
      const seleccion = await validarSelecciones(
        tx, organizationId, dto.itemIds, dto.familyIds, dto.categoryIds ?? [],
        dto.exclusionItemIds ?? [], dto.exclusionFamilyIds ?? [], dto.exclusionCategoryIds ?? [],
      );
      if (seleccion !== "ok") return { ok: false, ...mensaje(seleccion) };
      const [fila] = await tx.insert(p).values({
        id: dto.id, organizationId, code: dto.code, codeKey: dto.code,
        description: dto.description, network: dto.network, kind: dto.kind,
        percentBps: dto.percentBps, fixedValueMinor: dto.fixedValueMinor, currency: dto.currency,
        appliesToAll: dto.appliesToAll, active: dto.active,
        validFrom: dto.validFrom, validTo: dto.validTo, timeZone: dto.timeZone, maxUses: dto.maxUses,
        origin: dto.origin ?? "codigo", fixedScope: dto.fixedScope ?? null,
        perCustomerLimit: dto.perCustomerLimit ?? null,
        minimumEligibleMinor: dto.minimumEligibleMinor ?? null,
        createdByUserId: actorUserId, updatedByUserId: actorUserId,
      }).onConflictDoNothing({ target: [p.organizationId, p.codeKey] }).returning();
      if (!fila) return { ok: false, ...mensaje("codigo_existe") };
      await reemplazarSelecciones(tx, organizationId, dto.id, dto);
      const creado = await promoPorId(tx, organizationId, dto.id);
      if (!creado) throw new Error("No se releyó el código recién creado");
      await dejar(tx, escritura.actor ?? { tipo: "sesion", id: actorUserId }, organizationId, "promocion.creada", "promocion", dto.id);
      await escritura.alEscribir?.(tx, dto.id);
      return { ok: true, promo: creado };
    });
  } catch (error) {
    const code = codigoDeErrorDb(error);
    if (code === "23505") return { ok: false, ...mensaje("codigo_existe") };
    if (code === "23503") return { ok: false, ...mensaje("seleccion_invalida") };
    throw error;
  }
}

export async function editarPromo(
  organizationId: string, actorUserId: string, id: string, patch: PromoPatch, escritura: Escritura = {},
): Promise<ResultadoAdminPromo> {
  try {
    return await getDb().transaction(async (tx): Promise<ResultadoAdminPromo> => {
      await bloquearFamilias(tx, organizationId);
      await escritura.antesDeEscribir?.(tx);
      const actual = await promoPorId(tx, organizationId, id, true);
      if (!actual) return { ok: false, ...mensaje("no_encontrado") };
      const codigoPedido = patch.code !== undefined ? normalizarCodigo(patch.code) : actual.code;
      if (codigoPedido !== actual.code && actual.hasHistory) return { ok: false, ...mensaje("codigo_inmutable") };
      const seleccion = normalizarSeleccion(
        { appliesToAll: patch.appliesToAll ?? actual.appliesToAll },
        patch.itemIds ?? actual.itemIds,
        patch.familyIds ?? actual.familyIds,
        patch.categoryIds ?? actual.categoryIds ?? [],
      );
      const kind = patch.kind ?? actual.kind;
      const dto: PromoDto = {
        ...actual,
        code: codigoPedido,
        description: patch.description !== undefined ? (patch.description?.trim() || null) : actual.description,
        network: patch.network !== undefined ? (patch.network?.trim() || null) : actual.network,
        kind,
        percentBps: kind === "percent"
          ? (patch.percentBps !== undefined ? patch.percentBps : (patch.kind !== undefined ? null : actual.percentBps))
          : null,
        fixedValueMinor: kind === "fixed"
          ? (patch.fixedValueMinor !== undefined ? patch.fixedValueMinor : (patch.kind !== undefined ? null : actual.fixedValueMinor))
          : null,
        currency: kind === "fixed"
          ? (patch.currency !== undefined ? patch.currency : (patch.kind !== undefined ? null : actual.currency))
          : null,
        appliesToAll: patch.appliesToAll ?? actual.appliesToAll,
        itemIds: seleccion.itemIds,
        familyIds: seleccion.familyIds,
        categoryIds: seleccion.categoryIds,
        exclusionItemIds: patch.excludeItemIds !== undefined ? [...new Set(patch.excludeItemIds)] : (actual.exclusionItemIds ?? []),
        exclusionFamilyIds: patch.excludeFamilyIds !== undefined ? [...new Set(patch.excludeFamilyIds)] : (actual.exclusionFamilyIds ?? []),
        exclusionCategoryIds: patch.excludeCategoryIds !== undefined ? [...new Set(patch.excludeCategoryIds)] : (actual.exclusionCategoryIds ?? []),
        origin: patch.origin ?? actual.origin ?? "codigo",
        fixedScope: kind === "fixed"
          ? (patch.fixedScope !== undefined ? patch.fixedScope : (actual.fixedScope ?? "global"))
          : null,
        perCustomerLimit: patch.perCustomerLimit !== undefined ? patch.perCustomerLimit : (actual.perCustomerLimit ?? null),
        minimumEligibleMinor: patch.minimumEligibleMinor !== undefined ? patch.minimumEligibleMinor : (actual.minimumEligibleMinor ?? null),
        active: patch.active ?? actual.active,
        validFrom: patch.validFrom !== undefined ? patch.validFrom : actual.validFrom,
        validTo: patch.validTo !== undefined ? patch.validTo : actual.validTo,
        timeZone: patch.timeZone !== undefined ? patch.timeZone : actual.timeZone,
        maxUses: patch.maxUses !== undefined ? patch.maxUses : actual.maxUses,
      };
      const invalido = validarDatos(dto);
      if (invalido) return { ok: false, ...mensaje(invalido) };
      // Cualquier resultado con configuración nueva exige ambas fechas; un
      // heredado sin configuración nueva conserva su vigencia abierta.
      if (usaConfiguracionNueva(dto) && (!dto.validFrom || !dto.validTo)) {
        return { ok: false, ...mensaje("fechas_obligatorias") };
      }
      if (dto.maxUses !== null && dto.maxUses < actual.uses) return { ok: false, ...mensaje("cupo_menor_usos") };
      if (codigoPedido !== actual.code) {
        const [choque] = await tx.select({ id: p.id }).from(p).where(scoped(
          p.organizationId, organizationId, eq(p.codeKey, codigoPedido), ne(p.id, id),
        )).limit(1);
        if (choque) return { ok: false, ...mensaje("codigo_existe") };
      }
      const seleccionValida = await validarSelecciones(
        tx, organizationId, dto.itemIds, dto.familyIds, dto.categoryIds ?? [],
        dto.exclusionItemIds ?? [], dto.exclusionFamilyIds ?? [], dto.exclusionCategoryIds ?? [],
      );
      if (seleccionValida !== "ok") return { ok: false, ...mensaje(seleccionValida) };
      await tx.update(p).set({
        code: dto.code, codeKey: dto.code, description: dto.description, network: dto.network,
        kind: dto.kind, percentBps: dto.percentBps, fixedValueMinor: dto.fixedValueMinor,
        currency: dto.currency, appliesToAll: dto.appliesToAll, active: dto.active,
        validFrom: dto.validFrom, validTo: dto.validTo, timeZone: dto.timeZone, maxUses: dto.maxUses,
        origin: dto.origin ?? "codigo", fixedScope: dto.fixedScope ?? null,
        perCustomerLimit: dto.perCustomerLimit ?? null,
        minimumEligibleMinor: dto.minimumEligibleMinor ?? null,
        updatedByUserId: actorUserId, updatedAt: new Date(),
      }).where(scoped(p.organizationId, organizationId, eq(p.id, id)));
      await reemplazarSelecciones(tx, organizationId, id, dto);
      const actualizado = await promoPorId(tx, organizationId, id);
      if (!actualizado) throw new Error("No se releyó el código actualizado");
      const autor = escritura.actor ?? { tipo: "sesion" as const, id: actorUserId };
      if (dto.active !== actual.active) {
        await dejar(tx, autor, organizationId, dto.active ? "promocion.activada" : "promocion.desactivada", "promocion", id);
      }
      if (Object.keys(patch).some((k) => k !== "active" && patch[k as keyof PromoPatch] !== undefined)) {
        await dejar(tx, autor, organizationId, "promocion.editada", "promocion", id);
      }
      return { ok: true, promo: actualizado };
    });
  } catch (error) {
    const code = codigoDeErrorDb(error);
    if (code === "23505") return { ok: false, ...mensaje("codigo_existe") };
    if (code === "23503") return { ok: false, ...mensaje("seleccion_invalida") };
    throw error;
  }
}

export async function eliminarPromo(
  organizationId: string, id: string, actor?: ActorAuditoria,
): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  try {
    return await getDb().transaction(async (tx) => {
      const [fila] = await tx.select({ id: p.id }).from(p).where(scoped(
        p.organizationId, organizationId, eq(p.id, id),
      )).limit(1).for("update");
      if (!fila) return { ok: false as const, ...mensaje("no_encontrado") };
      const [historial] = await tx.select({ n: sql<number>`count(*)::int` }).from(canje)
        .where(scoped(canje.organizationId, organizationId, eq(canje.promoId, id)));
      const [historialAward] = await tx.select({ n: sql<number>`count(*)::int` }).from(award)
        .where(scoped(award.organizationId, organizationId, eq(award.promoId, id)));
      if ((historial?.n ?? 0) + (historialAward?.n ?? 0) > 0) return { ok: false as const, ...mensaje("con_historial") };
      await tx.delete(p).where(scoped(p.organizationId, organizationId, eq(p.id, id)));
      await dejar(tx, actor, organizationId, "promocion.eliminada", "promocion", id);
      return { ok: true as const };
    });
  } catch (error) {
    if (codigoDeErrorDb(error) === "23503") return { ok: false, ...mensaje("con_historial") };
    throw error;
  }
}

/**
 * Códigos utilizables que cubren cada artículo para la columna informativa
 * «Promo» de Inventario (RF-10): activos, vigentes en `ahora`, con cupo y
 * moneda compatible. No reserva cupo ni elige entre varios; un código sale
 * una sola vez por artículo aunque varias reglas lo cubran.
 */
export async function promosPorArticulo(
  organizationId: string,
  items: ReadonlyArray<{ id: string; familyId: string | null }>,
  currency: string,
  ahora: Date,
  db: Lector = getDb(),
): Promise<Map<string, string[]>> {
  const resultado = new Map<string, string[]>();
  if (items.length === 0) return resultado;
  const [promos, familias] = await Promise.all([
    listarPromosDesde(db, organizationId),
    db.select({ id: schema.inventoryFamily.id, parentId: schema.inventoryFamily.parentId })
      .from(schema.inventoryFamily).where(scoped(schema.inventoryFamily.organizationId, organizationId)),
  ]);
  const disponibles = promos.filter((promo) => {
    if (promo.origin === "automatica") return false;
    if (!promo.active) return false;
    if (estadoDeVentana(promo, ahora) !== null) return false;
    if (promo.maxUses !== null && promo.uses >= promo.maxUses) return false;
    if (promo.kind === "fixed" && promo.currency !== currency) return false;
    return true;
  });
  const coberturas = disponibles.map((promo) => ({
    promo,
    cubiertas: familiasCubiertas(familias, promo.familyIds),
  }));
  for (const item of items) {
    const codes = new Set<string>();
    for (const { promo, cubiertas } of coberturas) {
      if (promo.appliesToAll || promo.itemIds.includes(item.id) || (item.familyId !== null && cubiertas.has(item.familyId))) {
        codes.add(promo.code);
      }
    }
    resultado.set(item.id, [...codes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  }
  return resultado;
}

async function listarPromosDesde(db: Lector, organizationId: string): Promise<PromoDto[]> {
  const [filas, { activos, historial }, sel] = await Promise.all([
    db.select().from(p).where(scoped(p.organizationId, organizationId)).orderBy(asc(p.createdAt), asc(p.id)),
    conteosDeCanjes(db, organizationId),
    seleccionesDePromos(db, organizationId),
  ]);
  return filas.map((fila) => filaADto(
    fila,
    sel.itemsPor.get(fila.id) ?? [],
    sel.familiasPor.get(fila.id) ?? [],
    activos.get(fila.id) ?? 0,
    (historial.get(fila.id) ?? 0) > 0,
    {
      categoryIds: sel.categoriasPor.get(fila.id) ?? [],
      exclusionItemIds: sel.exItemsPor.get(fila.id) ?? [],
      exclusionFamilyIds: sel.exFamiliasPor.get(fila.id) ?? [],
      exclusionCategoryIds: sel.exCategoriasPor.get(fila.id) ?? [],
    },
  ));
}

/** Resuelve un código normalizado (solo códigos manuales) y lo arma para el motor. */
export async function promoParaCotizarPorCodigo(
  db: Lector, organizationId: string, code: string, bloquear = false,
): Promise<PromoParaCotizar | null> {
  const clave = normalizarCodigo(code);
  const consulta = db.select({ id: p.id }).from(p)
    .where(scoped(p.organizationId, organizationId, eq(p.codeKey, clave), eq(p.origin, "codigo"))).limit(1);
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  if (!fila) return null;
  return promoParaCotizar(db, organizationId, fila.id, false);
}

/** Para el cálculo de pedidos: arma la forma pura desde la fila y sus selecciones. */
export async function promoParaCotizar(
  db: Lector, organizationId: string, id: string, bloquear = false,
): Promise<PromoParaCotizar | null> {
  const consulta = db.select().from(p).where(scoped(p.organizationId, organizationId, eq(p.id, id))).limit(1);
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  if (!fila) return null;
  const [
    items, fams, cats, exItems, exFams, exCats, usosOld, usosNew,
  ] = await Promise.all([
    db.select({ itemId: pi.inventoryItemId }).from(pi).where(scoped(pi.organizationId, organizationId, eq(pi.promoId, id))),
    db.select({ familyId: pf.familyId }).from(pf).where(scoped(pf.organizationId, organizationId, eq(pf.promoId, id))),
    db.select({ categoryId: pc.categoryId }).from(pc).where(scoped(pc.organizationId, organizationId, eq(pc.promoId, id))),
    db.select({ itemId: pei.inventoryItemId }).from(pei).where(scoped(pei.organizationId, organizationId, eq(pei.promoId, id))),
    db.select({ familyId: pef.familyId }).from(pef).where(scoped(pef.organizationId, organizationId, eq(pef.promoId, id))),
    db.select({ categoryId: pec.categoryId }).from(pec).where(scoped(pec.organizationId, organizationId, eq(pec.promoId, id))),
    db.select({ n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId, eq(canje.promoId, id), eq(canje.status, "activo"))),
    db.select({ n: sql<number>`count(*)::int` }).from(award)
      .where(scoped(award.organizationId, organizationId, eq(award.promoId, id), eq(award.status, "activo"))),
  ]);
  return {
    id: fila.id,
    code: fila.code,
    description: fila.description,
    kind: fila.kind,
    percentBps: fila.percentBps,
    fixedValueMinor: fila.fixedValueMinor,
    currency: fila.currency,
    appliesToAll: fila.appliesToAll,
    itemIds: items.map((x) => x.itemId),
    familyIds: fams.map((x) => x.familyId),
    origin: fila.origin,
    fixedScope: fila.fixedScope,
    perCustomerLimit: fila.perCustomerLimit,
    minimumEligibleMinor: fila.minimumEligibleMinor,
    categoryIds: cats.map((x) => x.categoryId),
    exclusionItemIds: exItems.map((x) => x.itemId),
    exclusionFamilyIds: exFams.map((x) => x.familyId),
    exclusionCategoryIds: exCats.map((x) => x.categoryId),
    active: fila.active,
    validFrom: fila.validFrom,
    validTo: fila.validTo,
    timeZone: fila.timeZone,
    maxUses: fila.maxUses,
    uses: (usosOld[0]?.n ?? 0) + (usosNew[0]?.n ?? 0),
  };
}

/** 117 — Promociones automáticas explícitas de la organización para el motor. */
export async function promocionesAutomaticasParaPolitica(
  db: Lector, organizationId: string,
): Promise<Array<PromoParaCotizar & { organizationId: string }>> {
  const filas = await db.select({ id: p.id, organizationId: p.organizationId }).from(p)
    .where(scoped(p.organizationId, organizationId, eq(p.origin, "automatica")));
  const resultado: Array<PromoParaCotizar & { organizationId: string }> = [];
  for (const fila of filas) {
    const promo = await promoParaCotizar(db, organizationId, fila.id, false);
    if (promo) resultado.push({ ...promo, organizationId: fila.organizationId });
  }
  return resultado;
}
