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
const canje = schema.promoRedemption;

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
  const [activos, historial] = await Promise.all([
    db.select({ promoId: canje.promoId, n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId, eq(canje.status, "activo")))
      .groupBy(canje.promoId),
    db.select({ promoId: canje.promoId, n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId))
      .groupBy(canje.promoId),
  ]);
  return {
    activos: new Map(activos.map((f) => [f.promoId, f.n])),
    historial: new Map(historial.map((f) => [f.promoId, f.n])),
  };
}

async function seleccionesDePromos(db: Lector, organizationId: string) {
  const [items, familias] = await Promise.all([
    db.select({ promoId: pi.promoId, itemId: pi.inventoryItemId }).from(pi)
      .where(scoped(pi.organizationId, organizationId)),
    db.select({ promoId: pf.promoId, familyId: pf.familyId }).from(pf)
      .where(scoped(pf.organizationId, organizationId)),
  ]);
  const itemsPor = new Map<string, string[]>();
  const familiasPor = new Map<string, string[]>();
  for (const i of items) {
    const lista = itemsPor.get(i.promoId);
    if (lista) lista.push(i.itemId); else itemsPor.set(i.promoId, [i.itemId]);
  }
  for (const f of familias) {
    const lista = familiasPor.get(f.promoId);
    if (lista) lista.push(f.familyId); else familiasPor.set(f.promoId, [f.familyId]);
  }
  return { itemsPor, familiasPor };
}

export async function listarPromos(organizationId: string): Promise<PromoDto[]> {
  const db = getDb();
  const [filas, { activos, historial }, { itemsPor, familiasPor }] = await Promise.all([
    db.select().from(p).where(scoped(p.organizationId, organizationId)).orderBy(asc(p.createdAt), asc(p.id)),
    conteosDeCanjes(db, organizationId),
    seleccionesDePromos(db, organizationId),
  ]);
  return filas.map((fila) => filaADto(
    fila,
    itemsPor.get(fila.id) ?? [],
    familiasPor.get(fila.id) ?? [],
    activos.get(fila.id) ?? 0,
    (historial.get(fila.id) ?? 0) > 0,
  ));
}

/** Lee una promoción por id dentro de la transacción; `null` si no es de la organización. */
export async function promoPorId(
  db: Lector, organizationId: string, id: string, bloquear = false,
): Promise<PromoDto | null> {
  const consulta = db.select().from(p).where(scoped(p.organizationId, organizationId, eq(p.id, id))).limit(1);
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  if (!fila) return null;
  const [items, fams, activos, historial] = await Promise.all([
    db.select({ itemId: pi.inventoryItemId }).from(pi).where(scoped(pi.organizationId, organizationId, eq(pi.promoId, id))),
    db.select({ familyId: pf.familyId }).from(pf).where(scoped(pf.organizationId, organizationId, eq(pf.promoId, id))),
    db.select({ n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId, eq(canje.promoId, id), eq(canje.status, "activo"))),
    db.select({ n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId, eq(canje.promoId, id))),
  ]);
  return filaADto(fila, items.map((x) => x.itemId), fams.map((x) => x.familyId), activos[0]?.n ?? 0, (historial[0]?.n ?? 0) > 0);
}

/**
 * Verifica que las selecciones pertenezcan a la organización. Se llama dentro
 * de la transacción; las FK compuestas son la defensa final ante una carrera.
 */
async function validarSelecciones(
  tx: Transaccion, organizationId: string, itemIds: string[], familyIds: string[],
): Promise<"ok" | "seleccion_invalida"> {
  if (itemIds.length > 0) {
    const filas = await tx.select({ id: schema.inventoryItem.id }).from(schema.inventoryItem)
      .where(scoped(schema.inventoryItem.organizationId, organizationId, inArray(schema.inventoryItem.id, itemIds)));
    if (filas.length !== itemIds.length) return "seleccion_invalida";
  }
  if (familyIds.length > 0) {
    const filas = await tx.select({ id: schema.inventoryFamily.id }).from(schema.inventoryFamily)
      .where(scoped(schema.inventoryFamily.organizationId, organizationId, inArray(schema.inventoryFamily.id, familyIds)));
    if (filas.length !== familyIds.length) return "seleccion_invalida";
  }
  return "ok";
}

function validarDatos(dto: PromoDto): string | null {
  if (!dto.code || !codigoPromoValido(dto.code) || dto.code !== normalizarCodigo(dto.code)) return "datos_invalidos";
  if (!zonaHorariaValida(dto.timeZone)) return "zona_invalida";
  if (dto.validFrom !== null && !esFechaValida(dto.validFrom)) return "datos_invalidos";
  if (dto.validTo !== null && !esFechaValida(dto.validTo)) return "datos_invalidos";
  if (dto.validFrom !== null && dto.validTo !== null && dto.validFrom > dto.validTo) return "fechas_invalidas";
  if (dto.maxUses !== null && (!Number.isInteger(dto.maxUses) || dto.maxUses < 1)) return "datos_invalidos";
  if (dto.kind === "percent") {
    if (!dto.percentBps || !Number.isInteger(dto.percentBps) || dto.percentBps < 1 || dto.percentBps > 10_000) return "datos_invalidos";
    if (dto.fixedValueMinor !== null || dto.currency !== null) return "datos_invalidos";
  } else {
    if (!dto.fixedValueMinor || !Number.isSafeInteger(dto.fixedValueMinor) || dto.fixedValueMinor <= 0) return "datos_invalidos";
    if (!dto.currency || !isCurrency(dto.currency)) return "datos_invalidos";
    if (dto.percentBps !== null) return "datos_invalidos";
  }
  if (!dto.appliesToAll && dto.itemIds.length === 0 && dto.familyIds.length === 0) return "datos_invalidos";
  return null;
}

function normalizarSeleccion(dto: Pick<PromoDto, "appliesToAll">, items: string[], familyIds: string[]) {
  if (dto.appliesToAll) return { itemIds: [] as string[], familyIds: [] as string[] };
  return { itemIds: [...new Set(items)], familyIds: [...new Set(familyIds)] };
}

async function reemplazarSelecciones(tx: Transaccion, organizationId: string, promoId: string, dto: PromoDto) {
  await tx.delete(pi).where(scoped(pi.organizationId, organizationId, eq(pi.promoId, promoId)));
  await tx.delete(pf).where(scoped(pf.organizationId, organizationId, eq(pf.promoId, promoId)));
  if (dto.appliesToAll) return;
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
}

function codigoDeErrorDb(error: unknown): string | undefined {
  return (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
}

function desdeEntrada(d: PromoEntrada): PromoDto {
  const ahora = new Date().toISOString();
  const seleccion = normalizarSeleccion(d, d.itemIds, d.familyIds);
  return {
    id: newId("promoCode"),
    code: normalizarCodigo(d.code),
    description: d.description?.trim() || null,
    network: d.network?.trim() || null,
    kind: d.kind,
    percentBps: d.kind === "percent" ? (d.percentBps ?? null) : null,
    fixedValueMinor: d.kind === "fixed" ? (d.fixedValueMinor ?? null) : null,
    currency: d.kind === "fixed" ? (d.currency ?? null) : null,
    appliesToAll: d.appliesToAll,
    itemIds: seleccion.itemIds,
    familyIds: seleccion.familyIds,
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
  organizationId: string, actorUserId: string, entrada: PromoEntrada,
): Promise<ResultadoAdminPromo> {
  const dto = desdeEntrada(entrada);
  const invalido = validarDatos(dto);
  if (invalido) return { ok: false, ...mensaje(invalido) };
  try {
    return await getDb().transaction(async (tx): Promise<ResultadoAdminPromo> => {
      await bloquearFamilias(tx, organizationId);
      const seleccion = await validarSelecciones(tx, organizationId, dto.itemIds, dto.familyIds);
      if (seleccion !== "ok") return { ok: false, ...mensaje(seleccion) };
      const [fila] = await tx.insert(p).values({
        id: dto.id, organizationId, code: dto.code, codeKey: dto.code,
        description: dto.description, network: dto.network, kind: dto.kind,
        percentBps: dto.percentBps, fixedValueMinor: dto.fixedValueMinor, currency: dto.currency,
        appliesToAll: dto.appliesToAll, active: dto.active,
        validFrom: dto.validFrom, validTo: dto.validTo, timeZone: dto.timeZone, maxUses: dto.maxUses,
        createdByUserId: actorUserId, updatedByUserId: actorUserId,
      }).onConflictDoNothing({ target: [p.organizationId, p.codeKey] }).returning();
      if (!fila) return { ok: false, ...mensaje("codigo_existe") };
      await reemplazarSelecciones(tx, organizationId, dto.id, dto);
      const creado = await promoPorId(tx, organizationId, dto.id);
      if (!creado) throw new Error("No se releyó el código recién creado");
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
  organizationId: string, actorUserId: string, id: string, patch: PromoPatch,
): Promise<ResultadoAdminPromo> {
  try {
    return await getDb().transaction(async (tx): Promise<ResultadoAdminPromo> => {
      await bloquearFamilias(tx, organizationId);
      const actual = await promoPorId(tx, organizationId, id, true);
      if (!actual) return { ok: false, ...mensaje("no_encontrado") };
      const codigoPedido = patch.code !== undefined ? normalizarCodigo(patch.code) : actual.code;
      if (codigoPedido !== actual.code && actual.hasHistory) return { ok: false, ...mensaje("codigo_inmutable") };
      const seleccion = normalizarSeleccion(
        { appliesToAll: patch.appliesToAll ?? actual.appliesToAll },
        patch.itemIds ?? actual.itemIds,
        patch.familyIds ?? actual.familyIds,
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
        active: patch.active ?? actual.active,
        validFrom: patch.validFrom !== undefined ? patch.validFrom : actual.validFrom,
        validTo: patch.validTo !== undefined ? patch.validTo : actual.validTo,
        timeZone: patch.timeZone !== undefined ? patch.timeZone : actual.timeZone,
        maxUses: patch.maxUses !== undefined ? patch.maxUses : actual.maxUses,
      };
      const invalido = validarDatos(dto);
      if (invalido) return { ok: false, ...mensaje(invalido) };
      if (dto.maxUses !== null && dto.maxUses < actual.uses) return { ok: false, ...mensaje("cupo_menor_usos") };
      if (codigoPedido !== actual.code) {
        const [choque] = await tx.select({ id: p.id }).from(p).where(scoped(
          p.organizationId, organizationId, eq(p.codeKey, codigoPedido), ne(p.id, id),
        )).limit(1);
        if (choque) return { ok: false, ...mensaje("codigo_existe") };
      }
      const seleccionValida = await validarSelecciones(tx, organizationId, dto.itemIds, dto.familyIds);
      if (seleccionValida !== "ok") return { ok: false, ...mensaje(seleccionValida) };
      await tx.update(p).set({
        code: dto.code, codeKey: dto.code, description: dto.description, network: dto.network,
        kind: dto.kind, percentBps: dto.percentBps, fixedValueMinor: dto.fixedValueMinor,
        currency: dto.currency, appliesToAll: dto.appliesToAll, active: dto.active,
        validFrom: dto.validFrom, validTo: dto.validTo, timeZone: dto.timeZone, maxUses: dto.maxUses,
        updatedByUserId: actorUserId, updatedAt: new Date(),
      }).where(scoped(p.organizationId, organizationId, eq(p.id, id)));
      await reemplazarSelecciones(tx, organizationId, id, dto);
      const actualizado = await promoPorId(tx, organizationId, id);
      if (!actualizado) throw new Error("No se releyó el código actualizado");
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
  organizationId: string, id: string,
): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  try {
    return await getDb().transaction(async (tx) => {
      const [fila] = await tx.select({ id: p.id }).from(p).where(scoped(
        p.organizationId, organizationId, eq(p.id, id),
      )).limit(1).for("update");
      if (!fila) return { ok: false as const, ...mensaje("no_encontrado") };
      const [historial] = await tx.select({ n: sql<number>`count(*)::int` }).from(canje)
        .where(scoped(canje.organizationId, organizationId, eq(canje.promoId, id)));
      if ((historial?.n ?? 0) > 0) return { ok: false as const, ...mensaje("con_historial") };
      await tx.delete(p).where(scoped(p.organizationId, organizationId, eq(p.id, id)));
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
  const [filas, { activos, historial }, { itemsPor, familiasPor }] = await Promise.all([
    db.select().from(p).where(scoped(p.organizationId, organizationId)).orderBy(asc(p.createdAt), asc(p.id)),
    conteosDeCanjes(db, organizationId),
    seleccionesDePromos(db, organizationId),
  ]);
  return filas.map((fila) => filaADto(
    fila,
    itemsPor.get(fila.id) ?? [],
    familiasPor.get(fila.id) ?? [],
    activos.get(fila.id) ?? 0,
    (historial.get(fila.id) ?? 0) > 0,
  ));
}

/** Resuelve un código normalizado y lo arma para el motor de cotización. */
export async function promoParaCotizarPorCodigo(
  db: Lector, organizationId: string, code: string, bloquear = false,
): Promise<PromoParaCotizar | null> {
  const clave = normalizarCodigo(code);
  const consulta = db.select({ id: p.id }).from(p)
    .where(scoped(p.organizationId, organizationId, eq(p.codeKey, clave))).limit(1);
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
  const [items, fams, usos] = await Promise.all([
    db.select({ itemId: pi.inventoryItemId }).from(pi).where(scoped(pi.organizationId, organizationId, eq(pi.promoId, id))),
    db.select({ familyId: pf.familyId }).from(pf).where(scoped(pf.organizationId, organizationId, eq(pf.promoId, id))),
    db.select({ n: sql<number>`count(*)::int` }).from(canje)
      .where(scoped(canje.organizationId, organizationId, eq(canje.promoId, id), eq(canje.status, "activo"))),
  ]);
  return {
    id: fila.id,
    code: fila.code,
    kind: fila.kind,
    percentBps: fila.percentBps,
    fixedValueMinor: fila.fixedValueMinor,
    currency: fila.currency,
    appliesToAll: fila.appliesToAll,
    itemIds: items.map((x) => x.itemId),
    familyIds: fams.map((x) => x.familyId),
    active: fila.active,
    validFrom: fila.validFrom,
    validTo: fila.validTo,
    timeZone: fila.timeZone,
    maxUses: fila.maxUses,
    uses: usos[0]?.n ?? 0,
  };
}
