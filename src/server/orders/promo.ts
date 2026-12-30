import type { Escritura } from "@/server/actividad/constancia";
import { createHmac } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  MENSAJE_RECHAZO_PROMO, codigoPromoValido, cotizarPromo, ivaMitadArriba, normalizarCodigo,
  type CotizacionPromo, type CotizacionPromoOk, type FamiliaParaPromo, type LineaParaPromo,
  type LineaCotizadaPromo, type MotivoRechazoPromo, type PromoLineaDto, type PromoPreviewDto,
  type PromoRedemptionDto,
} from "@/lib/promos";
import type { ResultadoPolitica } from "@/lib/promos-politica";
import { promoParaCotizarPorCodigo, promocionesAutomaticasParaPolitica } from "@/server/promos";
import { bloquearFamilias } from "@/server/orders/familias";
import {
  cupon094APolitica, evaluarPoliticaDePedido, type LineaPedidoFuente,
} from "@/server/orders/politica-promociones";
import type { VigenciaArticulo } from "@/lib/fiscal-pedido";

type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Lector = ReturnType<typeof getDb> | Transaccion;

const { customerOrder, customerOrderLine, inventoryItem, inventoryFamily, promoRedemption } = schema;
const promoAward = schema.promoAward;

/** HMAC con secreto del servidor: el token no permite probar costos por fuerza bruta. */
export function tokenDeHuella(huella: string): string {
  return createHmac("sha256", getEnv().BETTER_AUTH_SECRET).update(huella).digest("base64url");
}

type LineaConCosto = {
  lineId: string;
  quantity?: number;
  unitPriceMinor?: number;
  taxRateBps?: number | null;
  costMinor?: number | null;
};

function materialCostos(lineas: readonly LineaConCosto[]) {
  return [...lineas].map((l) => ({
    lineId: l.lineId,
    quantity: l.quantity ?? null,
    unitPriceMinor: l.unitPriceMinor ?? null,
    taxRateBps: l.taxRateBps ?? null,
    costMinor: l.costMinor ?? null,
  })).sort((a, b) => (a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0));
}

export function tokenDeCotizacion(cotizacion: CotizacionPromoOk, lineas: readonly LineaConCosto[] = []): string {
  return tokenDeHuella(JSON.stringify({ v: 2, huella: cotizacion.huella, lineas: materialCostos(lineas) }));
}

/** 094 legado — pérdida conocida solo en líneas con descuento > 0 (costo 0 es conocido, null no). */
export function requiereAutorizacionLegacy(
  cotizacion: CotizacionPromoOk, lineas: readonly LineaConCosto[],
): boolean {
  const porLinea = new Map(lineas.map((l) => [l.lineId, l]));
  return cotizacion.lines.some((l) => {
    if (l.discountMinor <= 0) return false;
    const fuente = porLinea.get(l.lineId);
    const costo = fuente?.costMinor;
    if (costo === null || costo === undefined) return false;
    const cantidad = fuente?.quantity ?? l.quantity;
    return l.netBaseMinor < costo * cantidad;
  });
}

export async function familiasDeLaOrganizacion(
  db: Lector, organizationId: string,
): Promise<FamiliaParaPromo[]> {
  return db.select({ id: inventoryFamily.id, parentId: inventoryFamily.parentId })
    .from(inventoryFamily)
    .where(scoped(inventoryFamily.organizationId, organizationId));
}

/**
 * Líneas de un pedido para cotizar: usa el precio, IVA y familia ACTUALES del
 * artículo (lo mismo que leerá la confirmación), con el snapshot de la línea
 * como respaldo si el artículo ya no existe. El cálculo no reserva stock.
 */
export async function lineasDePedidoParaPromo(
  db: Lector, organizationId: string, orderId: string,
): Promise<Array<LineaParaPromo & { costMinor: number | null; periodosFiscales: VigenciaArticulo[] | null }>> {
  const lineas = await db.select({
    id: customerOrderLine.id,
    inventoryItemId: customerOrderLine.inventoryItemId,
    quantity: customerOrderLine.quantity,
    snapshotPrice: customerOrderLine.unitPriceMinor,
    snapshotTax: customerOrderLine.taxRateBps,
  }).from(customerOrderLine)
    .where(scoped(customerOrderLine.organizationId, organizationId, eq(customerOrderLine.orderId, orderId)));
  if (lineas.length === 0) return [];
  const ids = [...new Set(lineas.map((l) => l.inventoryItemId))];
  const items = await db.select({
    id: inventoryItem.id, priceMinor: inventoryItem.priceMinor,
    taxRateBps: inventoryItem.taxRateBps, familyId: inventoryItem.familyId,
    categoryId: inventoryItem.categoryId, costMinor: inventoryItem.costMinor,
    periodosFiscales: inventoryItem.periodosFiscales,
  }).from(inventoryItem).where(scoped(
    inventoryItem.organizationId, organizationId, inArray(inventoryItem.id, ids),
  ));
  const porId = new Map(items.map((i) => [i.id, i]));
  return lineas.map((l) => {
    const item = porId.get(l.inventoryItemId);
    return {
      lineId: l.id,
      inventoryItemId: l.inventoryItemId,
      quantity: l.quantity,
      unitPriceMinor: item ? item.priceMinor : l.snapshotPrice,
      taxRateBps: item ? item.taxRateBps : l.snapshotTax,
      familyId: item ? item.familyId : null,
      categoryId: item?.categoryId ?? null,
      costMinor: item?.costMinor ?? null,
      periodosFiscales: item?.periodosFiscales ?? null,
    };
  });
}

export function lineaCotizadaADto(linea: LineaCotizadaPromo): PromoLineaDto {
  return {
    lineId: linea.lineId,
    inventoryItemId: linea.inventoryItemId,
    quantity: linea.quantity,
    unitPriceMinor: linea.unitPriceMinor,
    taxRateBps: linea.taxRateBps,
    eligible: linea.eligible,
    baseMinor: linea.baseMinor,
    discountMinor: linea.discountMinor,
    netBaseMinor: linea.netBaseMinor,
    taxMinor: linea.taxMinor,
  };
}

export function previewDtoDeCotizacion(
  cotizacion: CotizacionPromo, code: string, lineas: readonly LineaConCosto[] = [],
): PromoPreviewDto {
  if (!cotizacion.ok) {
    return { status: "invalida", code, motivo: cotizacion.motivo, mensaje: cotizacion.mensaje };
  }
  return {
    status: "valida",
    code: cotizacion.code,
    kind: cotizacion.kind,
    percentBps: cotizacion.percentBps,
    fixedValueMinor: cotizacion.fixedValueMinor,
    currency: cotizacion.currency,
    lines: cotizacion.lines.map(lineaCotizadaADto),
    subtotalMinor: cotizacion.subtotalMinor,
    discountMinor: cotizacion.discountMinor,
    taxMinor: cotizacion.taxMinor,
    totalMinor: cotizacion.totalMinor,
    previewToken: tokenDeCotizacion(cotizacion, lineas),
    requiereAutorizacion: requiereAutorizacionLegacy(cotizacion, lineas),
    ganadoresPorLinea: cotizacion.lines
      .filter((l) => l.discountMinor > 0)
      .map((l) => ({
        lineId: l.lineId, promoId: cotizacion.promoId, code: cotizacion.code,
        nombre: cotizacion.code, origin: "codigo", discountMinor: l.discountMinor,
      })),
    descartes: [],
  };
}

export function previewInvalida(code: string, motivo: MotivoRechazoPromo): PromoPreviewDto {
  return { status: "invalida", code, motivo, mensaje: MENSAJE_RECHAZO_PROMO[motivo] };
}

function motivoADescarte094(motivo: string): MotivoRechazoPromo {
  switch (motivo) {
    case "pausada": return "pausada";
    case "aun_no": return "aun_no";
    case "vencida": return "vencida";
    case "agotado": return "agotado";
    case "limite_cliente": return "agotado";
    case "moneda_incompatible": return "moneda_incompatible";
    case "sin_lineas": return "sin_lineas";
    case "sin_alcance": return "sin_lineas_elegibles";
    default: return "sin_beneficio";
  }
}

type LineaPedidoCompleta = LineaPedidoFuente & {
  periodosFiscales?: VigenciaArticulo[] | null;
};

type MetaPromoPolitica = {
  id: string;
  code: string;
  description: string | null;
  kind: "percent" | "fixed";
  percentBps: number | null;
  fixedValueMinor: number | null;
  currency: string | null;
  origin: "codigo" | "automatica";
};

export type ContextoPoliticaPedido = {
  resultado: ResultadoPolitica;
  lineasFuente: LineaPedidoCompleta[];
  familias: FamiliaParaPromo[];
  coupon: Awaited<ReturnType<typeof promoParaCotizarPorCodigo>>;
  automaticas: Array<Awaited<ReturnType<typeof promocionesAutomaticasParaPolitica>>[number]>;
  metas: Map<string, MetaPromoPolitica>;
};

async function usosPorClientePolitica(
  db: Lector, organizationId: string, promoIds: string[], contactId: string | null | undefined,
): Promise<Map<string, number>> {
  const resultado = new Map<string, number>();
  if (!contactId || promoIds.length === 0) return resultado;
  const [viejos, nuevos] = await Promise.all([
    db.select({ promoId: promoRedemption.promoId, n: sql<number>`count(*)::int` })
      .from(promoRedemption)
      .innerJoin(customerOrder, and(
        eq(customerOrder.id, promoRedemption.orderId),
        eq(customerOrder.organizationId, organizationId),
      ))
      .where(scoped(promoRedemption.organizationId, organizationId,
        eq(promoRedemption.status, "activo"),
        inArray(promoRedemption.promoId, promoIds),
        eq(customerOrder.contactId, contactId),
      )).groupBy(promoRedemption.promoId),
    db.select({ promoId: promoAward.promoId, n: sql<number>`count(*)::int` })
      .from(promoAward)
      .innerJoin(customerOrder, and(
        eq(customerOrder.id, promoAward.orderId),
        eq(customerOrder.organizationId, organizationId),
      ))
      .where(scoped(promoAward.organizationId, organizationId,
        eq(promoAward.status, "activo"),
        inArray(promoAward.promoId, promoIds),
        eq(customerOrder.contactId, contactId),
      )).groupBy(promoAward.promoId),
  ]);
  for (const f of [...viejos, ...nuevos]) {
    resultado.set(f.promoId, (resultado.get(f.promoId) ?? 0) + f.n);
  }
  return resultado;
}

/** ¿El pedido/código usa la política 117? Legados 094 sin funciones nuevas conservan su camino. */
export async function usaPolitica117(
  db: Lector, organizationId: string, promoCode: string | null | undefined,
): Promise<boolean> {
  const [automatica] = await db.select({ id: schema.promoCode.id }).from(schema.promoCode)
    .where(scoped(schema.promoCode.organizationId, organizationId, eq(schema.promoCode.origin, "automatica")))
    .limit(1);
  if (automatica) return true;
  if (!promoCode) return false;
  const codeKey = normalizarCodigo(promoCode);
  const [fila] = await db.select({
    id: schema.promoCode.id,
    fixedScope: schema.promoCode.fixedScope,
    perCustomerLimit: schema.promoCode.perCustomerLimit,
    minimumEligibleMinor: schema.promoCode.minimumEligibleMinor,
  }).from(schema.promoCode).where(scoped(
    schema.promoCode.organizationId, organizationId,
    eq(schema.promoCode.codeKey, codeKey), eq(schema.promoCode.origin, "codigo"),
  )).limit(1);
  if (!fila) return false;
  if (fila.fixedScope === "linea" || fila.perCustomerLimit !== null || fila.minimumEligibleMinor !== null) return true;
  const [cats, exI, exF, exC] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(schema.promoCodeCategory)
      .where(scoped(schema.promoCodeCategory.organizationId, organizationId, eq(schema.promoCodeCategory.promoId, fila.id))),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.promoCodeExclusionItem)
      .where(scoped(schema.promoCodeExclusionItem.organizationId, organizationId, eq(schema.promoCodeExclusionItem.promoId, fila.id))),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.promoCodeExclusionFamily)
      .where(scoped(schema.promoCodeExclusionFamily.organizationId, organizationId, eq(schema.promoCodeExclusionFamily.promoId, fila.id))),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.promoCodeExclusionCategory)
      .where(scoped(schema.promoCodeExclusionCategory.organizationId, organizationId, eq(schema.promoCodeExclusionCategory.promoId, fila.id))),
  ]);
  return (cats[0]?.n ?? 0) + (exI[0]?.n ?? 0) + (exF[0]?.n ?? 0) + (exC[0]?.n ?? 0) > 0;
}

export function tokenDePoliticaPura(resultado: ResultadoPolitica, lineas: readonly LineaConCosto[] = []): string {
  const porLinea = new Map(lineas.map((l) => [l.lineId, l]));
  const material = resultado.estado === "aplicada"
    ? {
        v: 2,
        estado: resultado.estado,
        lineas: resultado.lineas.map((l) => ({
          lineId: l.lineId,
          baseMinor: l.baseMinor,
          discountMinor: l.discountMinor,
          netBaseMinor: l.netBaseMinor,
          quantity: porLinea.get(l.lineId)?.quantity ?? null,
          taxRateBps: porLinea.get(l.lineId)?.taxRateBps ?? null,
          costMinor: porLinea.get(l.lineId)?.costMinor ?? null,
          ganador: l.ganador ? {
            promoId: l.ganador.promoId, origen: l.ganador.origen, codigo: l.ganador.codigo,
            kind: l.ganador.kind, percentBps: l.ganador.percentBps,
            fixedValueMinor: l.ganador.fixedValueMinor, fixedScope: l.ganador.fixedScope,
          } : null,
        })),
        ahorroTotalMinor: resultado.ahorroTotalMinor,
        codigoAplicado: resultado.codigoAplicado,
        descartes: resultado.descartes.map((d) => ({
          promoId: d.promoId, origen: d.origen, motivo: d.motivo,
          ...(d.ahorroActualMinor !== undefined ? { ahorroActualMinor: d.ahorroActualMinor } : {}),
        })),
        senalCosto: resultado.senalCosto,
      }
    : { v: 2, estado: resultado.estado, motivos: resultado.motivos.map((m) => m.codigo), lineas: materialCostos(lineas) };
  return tokenDeHuella(JSON.stringify(material));
}

/** Bloquea las automáticas en orden estable antes de tocar artículos (evita deadlock con confirmar/reponer). */
export async function bloquearPromocionesAutomaticas(
  db: Lector, organizationId: string,
): Promise<void> {
  await db.select({ id: schema.promoCode.id }).from(schema.promoCode)
    .where(scoped(schema.promoCode.organizationId, organizationId, eq(schema.promoCode.origin, "automatica")))
    .orderBy(schema.promoCode.id).for("update");
}

/** Evalúa la política 117 sobre el pedido con precio/IVA/familia/categoría/costo actuales. */
export async function evaluarPoliticaDelPedido(
  db: Lector,
  organizationId: string,
  order: { id: string; promoCode: string | null; currency: string; contactId?: string | null },
  ahora: Date,
  bloquear = false,
): Promise<ContextoPoliticaPedido> {
  const code = order.promoCode ? normalizarCodigo(order.promoCode) : null;
  const coupon = code ? await promoParaCotizarPorCodigo(db, organizationId, code, bloquear) : null;
  if (bloquear) await bloquearPromocionesAutomaticas(db, organizationId);
  const automaticas = await promocionesAutomaticasParaPolitica(db, organizationId);
  const [lineasFuente, familias] = await Promise.all([
    lineasDePedidoParaPromo(db, organizationId, order.id) as Promise<LineaPedidoCompleta[]>,
    familiasDeLaOrganizacion(db, organizationId),
  ]);
  const ids = [...(coupon ? [coupon.id] : []), ...automaticas.map((a) => a.id)];
  const usos = await usosPorClientePolitica(db, organizationId, ids, order.contactId);
  const automaticasPolitica = automaticas.map((a) => ({
    ...cupon094APolitica(a, { customerUses: usos.get(a.id) ?? 0 }),
    organizationId: a.organizationId,
  }));
  const resultado = evaluarPoliticaDePedido({
    organizationId,
    lineas: lineasFuente,
    ...(coupon ? { cupon: coupon } : {}),
    ...(coupon ? { opcionesCupon: { customerUses: usos.get(coupon.id) ?? 0 } } : {}),
    automaticas: automaticasPolitica,
    familias,
    currency: order.currency,
    ahora,
    zonaNegocio: coupon?.timeZone ?? automaticas[0]?.timeZone ?? "UTC",
  });
  const metas = new Map<string, MetaPromoPolitica>();
  if (coupon) metas.set(coupon.id, {
    id: coupon.id, code: coupon.code, description: coupon.description ?? null,
    kind: coupon.kind, percentBps: coupon.percentBps,
    fixedValueMinor: coupon.fixedValueMinor, currency: coupon.currency, origin: "codigo",
  });
  for (const a of automaticas) metas.set(a.id, {
    id: a.id, code: a.code, description: a.description ?? null,
    kind: a.kind, percentBps: a.percentBps,
    fixedValueMinor: a.fixedValueMinor, currency: a.currency, origin: "automatica",
  });
  return { resultado, lineasFuente, familias, coupon, automaticas, metas };
}

/** Traduce el resultado 117 al DTO de vista previa existente (sin costos ni datos internos). */
export function previewDtoDePolitica(
  ctx: ContextoPoliticaPedido,
  order: { promoCode: string | null; currency: string },
): PromoPreviewDto | null {
  const { resultado } = ctx;
  const codePedido = order.promoCode ? normalizarCodigo(order.promoCode) : null;
  if (resultado.estado === "requiere_revision") {
    const code = codePedido ?? "AUTO";
    return { status: "invalida", code, motivo: "sin_beneficio", mensaje: MENSAJE_RECHAZO_PROMO.sin_beneficio };
  }
  if (resultado.ahorroTotalMinor <= 0) {
    if (!codePedido || !ctx.coupon) return null;
    const desc = resultado.descartes.find((d) => d.promoId === ctx.coupon!.id);
    const motivo = motivoADescarte094(desc?.motivo ?? "sin_beneficio");
    return { status: "invalida", code: ctx.coupon.code, motivo, mensaje: MENSAJE_RECHAZO_PROMO[motivo] };
  }
  const primeraGanadora = resultado.lineas.find((l) => l.ganador !== null)?.ganador ?? null;
  const metaGanadora = primeraGanadora ? ctx.metas.get(primeraGanadora.promoId) : undefined;
  const meta = (codePedido && ctx.coupon ? ctx.metas.get(ctx.coupon.id) : metaGanadora) ?? metaGanadora;
  if (!meta) return null;
  const fuentePorLinea = new Map(ctx.lineasFuente.map((l) => [l.lineId, l]));
  const lines: PromoLineaDto[] = resultado.lineas.map((l) => {
    const fuente = fuentePorLinea.get(l.lineId);
    const taxRateBps = fuente?.taxRateBps ?? null;
    return {
      lineId: l.lineId,
      inventoryItemId: l.inventoryItemId,
      quantity: fuente?.quantity ?? 1,
      unitPriceMinor: fuente?.unitPriceMinor ?? l.baseMinor,
      taxRateBps,
      eligible: l.ganador !== null,
      baseMinor: l.baseMinor,
      discountMinor: l.discountMinor,
      netBaseMinor: l.netBaseMinor,
      taxMinor: ivaMitadArriba(l.netBaseMinor, taxRateBps),
    };
  });
  const subtotalMinor = lines.reduce((s, l) => s + l.baseMinor, 0);
  const discountMinor = resultado.ahorroTotalMinor;
  const taxMinor = lines.reduce((s, l) => s + l.taxMinor, 0);
  const totalMinor = subtotalMinor - discountMinor + taxMinor;
  const MENSAJE_DESCARTE: Record<string, string> = {
    no_mejora: "No mejora el descuento que ya aplica el pedido.",
    empate_automatica: "En empate se conserva la promoción automática y el código no se consume.",
    superada_por_otra: "Otra promoción da un mejor beneficio.",
    superada_por_global: "Un monto fijo global da un mejor beneficio total.",
    sin_alcance: "No alcanza ningún artículo de este pedido.",
    no_elegible: "No es elegible para los artículos de este pedido.",
    agotado: "Ya alcanzó su cupo total.",
    limite_cliente: "Este cliente ya alcanzó el límite de usos.",
    pausada: "La promoción está pausada.",
    vencida: "La promoción ya venció.",
    aun_no: "La promoción todavía no está vigente.",
    minimo_no_alcanzado: "No se alcanza la compra mínima elegible.",
    moneda_incompatible: "Es de otra moneda y no se convierte.",
    sin_beneficio: "No genera un descuento mayor que cero.",
    valor_invalido: "La configuración de la promoción no es válida.",
  };
  return {
    status: "valida",
    code: meta.code,
    kind: meta.kind,
    percentBps: meta.kind === "percent" ? meta.percentBps : null,
    fixedValueMinor: meta.kind === "fixed" ? meta.fixedValueMinor : null,
    currency: order.currency,
    lines,
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor,
    previewToken: tokenDePoliticaPura(resultado, ctx.lineasFuente),
    requiereAutorizacion: resultado.senalCosto.requiereAutorizacion,
    ganadoresPorLinea: resultado.lineas.flatMap((l) => {
      if (!l.ganador || l.discountMinor <= 0) return [];
      const m = ctx.metas.get(l.ganador.promoId);
      return [{
        lineId: l.lineId, promoId: l.ganador.promoId,
        code: m?.code ?? l.ganador.codigo ?? "", nombre: m?.description ?? null,
        origin: l.ganador.origen, discountMinor: l.discountMinor,
      }];
    }),
    descartes: resultado.descartes.map((d) => {
      const m = ctx.metas.get(d.promoId);
      return {
        promoId: d.promoId,
        code: m?.code ?? "",
        nombre: m?.description ?? null,
        origin: d.origen,
        motivo: d.motivo,
        mensaje: MENSAJE_DESCARTE[d.motivo] ?? "No se aplicó esta promoción.",
      };
    }),
  };
}

/** Persiste un canje por promoción ganadora (aditivo a promo_redemption). */
export async function registrarGanadoresPolitica(input: {
  tx: Transaccion;
  organizationId: string;
  orderId: string;
  actorUserId: string;
  cycle: number;
  currency: string;
  ctx: ContextoPoliticaPedido;
}): Promise<string[]> {
  const { tx, organizationId, orderId, actorUserId, cycle, currency, ctx } = input;
  if (ctx.resultado.estado !== "aplicada" || ctx.resultado.ahorroTotalMinor <= 0) return [];
  const fuentePorLinea = new Map(ctx.lineasFuente.map((l) => [l.lineId, l]));
  const grupos = new Map<string, {
    meta: MetaPromoPolitica;
    lines: PromoLineaDto[];
  }>();
  for (const linea of ctx.resultado.lineas) {
    if (!linea.ganador || linea.discountMinor <= 0) continue;
    const meta = ctx.metas.get(linea.ganador.promoId);
    if (!meta) continue;
    const fuente = fuentePorLinea.get(linea.lineId);
    const taxRateBps = fuente?.taxRateBps ?? null;
    const grupo = grupos.get(meta.id) ?? { meta, lines: [] };
    grupo.lines.push({
      lineId: linea.lineId,
      inventoryItemId: linea.inventoryItemId,
      quantity: fuente?.quantity ?? 1,
      unitPriceMinor: fuente?.unitPriceMinor ?? linea.baseMinor,
      taxRateBps,
      eligible: true,
      baseMinor: linea.baseMinor,
      discountMinor: linea.discountMinor,
      netBaseMinor: linea.netBaseMinor,
      taxMinor: ivaMitadArriba(linea.netBaseMinor, taxRateBps),
    });
    grupos.set(meta.id, grupo);
  }
  const ids: string[] = [];
  for (const { meta, lines } of [...grupos.values()].sort((a, b) => (a.meta.id < b.meta.id ? -1 : 1))) {
    const subtotalMinor = lines.reduce((s, l) => s + l.baseMinor, 0);
    const discountMinor = lines.reduce((s, l) => s + l.discountMinor, 0);
    const taxMinor = lines.reduce((s, l) => s + l.taxMinor, 0);
    const totalMinor = subtotalMinor - discountMinor + taxMinor;
    const [fila] = await tx.insert(promoAward).values({
      id: newId("promoAward"), organizationId, promoId: meta.id, orderId, cycle,
      code: meta.code, origin: meta.origin, kind: meta.kind,
      percentBps: meta.kind === "percent" ? meta.percentBps : null,
      fixedValueMinor: meta.kind === "fixed" ? meta.fixedValueMinor : null,
      currency,
      subtotalMinor, discountMinor, taxMinor, totalMinor,
      breakdown: lines, status: "activo", createdByUserId: actorUserId,
      createdAt: sql`clock_timestamp()`,
    }).returning({ id: promoAward.id });
    if (fila) ids.push(fila.id);
  }
  return ids;
}

/** Vista previa de un borrador con política 117 (si aplica) o 094 (legado). */
export async function previewDeBorrador(
  db: Lector,
  organizationId: string,
  order: Pick<typeof customerOrder.$inferSelect, "id" | "promoCode" | "currency"> & { contactId?: string | null },
  ahora: Date,
): Promise<PromoPreviewDto | null> {
  if (await usaPolitica117(db, organizationId, order.promoCode)) {
    const ctx = await evaluarPoliticaDelPedido(db, organizationId, order, ahora, false);
    if (order.promoCode && !ctx.coupon) {
      const code = normalizarCodigo(order.promoCode);
      return previewInvalida(code, "no_existe");
    }
    return previewDtoDePolitica(ctx, order);
  }
  if (!order.promoCode) return null;
  const code = normalizarCodigo(order.promoCode);
  const promo = await promoParaCotizarPorCodigo(db, organizationId, code);
  if (!promo) return previewInvalida(code, "no_existe");
  const [lineas, familias] = await Promise.all([
    lineasDePedidoParaPromo(db, organizationId, order.id),
    familiasDeLaOrganizacion(db, organizationId),
  ]);
  const cotizacion = cotizarPromo({ promo, lineas, currency: order.currency, ahora, familias });
  return previewDtoDeCotizacion(cotizacion, code, lineas);
}

export type ResultadoAplicarPromo =
  | { ok: true; code: string }
  | { ok: false; reason: "not_found" | "pedido_no_borrador" }
  | { ok: false; reason: "promo_invalida"; motivo: MotivoRechazoPromo; message: string };

/**
 * Aplica o quita (con `code: null`) un código en un borrador. La aplicación es
 * solo una propuesta: no consume cupo; valida contra el árbol y el cupo de
 * ese instante y guarda el código normalizado. Si el código no aplica no
 * modifica nada. Quitar siempre está permitido en borrador.
 */
export async function aplicarCodigoEnBorrador(input: {
  organizationId: string; orderId: string; code: string | null; ahora?: Date;
}, escritura: Escritura = {}): Promise<ResultadoAplicarPromo> {
  const { organizationId, orderId } = input;
  return getDb().transaction(async (tx): Promise<ResultadoAplicarPromo> => {
    const [order] = await tx.select().from(customerOrder).where(scoped(
      customerOrder.organizationId, organizationId, eq(customerOrder.id, orderId),
    )).limit(1).for("update");
    if (!order) return { ok: false, reason: "not_found" };
    if (order.status !== "borrador") return { ok: false, reason: "pedido_no_borrador" };
    if (input.code === null) {
      await tx.update(customerOrder).set({ promoCode: null, updatedAt: new Date() })
        .where(scoped(customerOrder.organizationId, organizationId, eq(customerOrder.id, orderId)));
      await escritura.alEscribir?.(tx, orderId);
      return { ok: true, code: "" };
    }
    const code = normalizarCodigo(input.code);
    if (!codigoPromoValido(code)) return { ok: false, reason: "promo_invalida", motivo: "no_existe", message: MENSAJE_RECHAZO_PROMO.no_existe };
    // El árbol de familias se lee bajo el mismo bloqueo que sus mutaciones: vista coherente.
    await bloquearFamilias(tx, organizationId);
    const ahora = input.ahora ?? new Date();
    if (await usaPolitica117(tx, organizationId, code)) {
      const ctx = await evaluarPoliticaDelPedido(
        tx, organizationId, { ...order, promoCode: code }, ahora, true,
      );
      if (!ctx.coupon) {
        return { ok: false, reason: "promo_invalida", motivo: "no_existe", message: MENSAJE_RECHAZO_PROMO.no_existe };
      }
      const res = ctx.resultado;
      if (res.estado === "requiere_revision") {
        return { ok: false, reason: "promo_invalida", motivo: "sin_beneficio", message: MENSAJE_RECHAZO_PROMO.sin_beneficio };
      }
      const descarte = res.descartes.find((d) => d.promoId === ctx.coupon!.id);
      const blandos = new Set(["no_mejora", "empate_automatica", "superada_por_otra", "superada_por_global"]);
      if (descarte && !blandos.has(descarte.motivo)) {
        const motivo = motivoADescarte094(descarte.motivo);
        return { ok: false, reason: "promo_invalida", motivo, message: MENSAJE_RECHAZO_PROMO[motivo] };
      }
      if (res.estado === "aplicada" && res.ahorroTotalMinor <= 0) {
        const motivo = descarte ? motivoADescarte094(descarte.motivo) : "sin_beneficio";
        return { ok: false, reason: "promo_invalida", motivo, message: MENSAJE_RECHAZO_PROMO[motivo] };
      }
      await tx.update(customerOrder).set({ promoCode: ctx.coupon.code, updatedAt: new Date() })
        .where(scoped(customerOrder.organizationId, organizationId, eq(customerOrder.id, orderId)));
      await escritura.alEscribir?.(tx, orderId);
      return { ok: true, code: ctx.coupon.code };
    }
    const promo = await promoParaCotizarPorCodigo(tx, organizationId, code);
    if (!promo) return { ok: false, reason: "promo_invalida", motivo: "no_existe", message: MENSAJE_RECHAZO_PROMO.no_existe };
    const [lineas, familias] = await Promise.all([
      lineasDePedidoParaPromo(tx, organizationId, order.id),
      familiasDeLaOrganizacion(tx, organizationId),
    ]);
    const cotizacion = cotizarPromo({ promo, lineas, currency: order.currency, ahora, familias });
    if (!cotizacion.ok) return { ok: false, reason: "promo_invalida", motivo: cotizacion.motivo, message: cotizacion.mensaje };
    await tx.update(customerOrder).set({ promoCode: promo.code, updatedAt: new Date() })
      .where(scoped(customerOrder.organizationId, organizationId, eq(customerOrder.id, orderId)));
    await escritura.alEscribir?.(tx, orderId);
    return { ok: true, code: promo.code };
  });
}

function lineasDeBreakdown(valor: unknown): PromoLineaDto[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((l): l is PromoLineaDto =>
    Boolean(l) && typeof l === "object" && typeof (l as PromoLineaDto).inventoryItemId === "string");
}

export async function redencionesDePedido(
  db: Lector, organizationId: string, orderId: string,
): Promise<PromoRedemptionDto[]> {
  const [filas, filasAward] = await Promise.all([
    db.select().from(promoRedemption).where(scoped(
      promoRedemption.organizationId, organizationId, eq(promoRedemption.orderId, orderId),
    )).orderBy(desc(promoRedemption.createdAt), desc(promoRedemption.cycle), desc(promoRedemption.id)),
    db.select().from(promoAward).where(scoped(
      promoAward.organizationId, organizationId, eq(promoAward.orderId, orderId),
    )).orderBy(desc(promoAward.createdAt), desc(promoAward.cycle), desc(promoAward.id)),
  ]);
  const viejas: PromoRedemptionDto[] = filas.map((fila) => ({
    id: fila.id,
    promoId: fila.promoId,
    code: fila.code,
    kind: fila.kind,
    percentBps: fila.percentBps,
    fixedValueMinor: fila.fixedValueMinor,
    currency: fila.currency,
    cycle: fila.cycle,
    subtotalMinor: fila.subtotalMinor,
    discountMinor: fila.discountMinor,
    taxMinor: fila.taxMinor,
    totalMinor: fila.totalMinor,
    lines: lineasDeBreakdown(fila.breakdown),
    status: fila.status,
    createdAt: fila.createdAt.toISOString(),
    releasedAt: fila.releasedAt?.toISOString() ?? null,
    releaseReason: fila.releaseReason === "cancelado" || fila.releaseReason === "borrador" ? fila.releaseReason : null,
  }));
  const nuevas: PromoRedemptionDto[] = filasAward.map((fila) => ({
    id: fila.id,
    promoId: fila.promoId,
    code: fila.code,
    kind: fila.kind,
    percentBps: fila.percentBps,
    fixedValueMinor: fila.fixedValueMinor,
    currency: fila.currency,
    cycle: fila.cycle,
    subtotalMinor: fila.subtotalMinor,
    discountMinor: fila.discountMinor,
    taxMinor: fila.taxMinor,
    totalMinor: fila.totalMinor,
    lines: lineasDeBreakdown(fila.breakdown),
    status: fila.status,
    createdAt: fila.createdAt.toISOString(),
    releasedAt: fila.releasedAt?.toISOString() ?? null,
    releaseReason: fila.releaseReason === "cancelado" || fila.releaseReason === "borrador" ? fila.releaseReason : null,
  }));
  return [...viejas, ...nuevas].sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.cycle - a.cycle,
  );
}

/**
 * Guarda el canje activo de una confirmación con su desglose histórico
 * inmutable. Debe llamarse dentro de la transacción de confirmación, con el
 * pedido, el árbol de familias y la fila de la promo ya bloqueados.
 */
export async function registrarCanje(input: {
  tx: Transaccion;
  organizationId: string;
  orderId: string;
  actorUserId: string;
  cycle: number;
  promoId: string;
  cotizacion: CotizacionPromoOk;
}) {
  const { tx, organizationId, orderId, actorUserId, cycle, promoId, cotizacion } = input;
  const [fila] = await tx.insert(promoRedemption).values({
    id: newId("promoRedemption"),
    organizationId,
    promoId,
    orderId,
    cycle,
    code: cotizacion.code,
    kind: cotizacion.kind,
    percentBps: cotizacion.percentBps,
    fixedValueMinor: cotizacion.fixedValueMinor,
    currency: cotizacion.currency,
    subtotalMinor: cotizacion.subtotalMinor,
    discountMinor: cotizacion.discountMinor,
    taxMinor: cotizacion.taxMinor,
    totalMinor: cotizacion.totalMinor,
    breakdown: cotizacion.lines.map(lineaCotizadaADto),
    status: "activo",
    createdByUserId: actorUserId,
    createdAt: sql`clock_timestamp()`,
  }).returning({ id: promoRedemption.id });
  if (!fila) throw new Error("No se registró el canje del código");
  return fila.id;
}

/**
 * Libera el canje activo de un pedido al cancelarlo o volverlo a borrador.
 * Debe llamarse con el pedido ya bloqueado, dentro de la transacción de la
 * transición admitida. Bloquea la fila de la promo para serializar el cupo
 * frente a confirmaciones concurrentes. Devuelve `true` solo si liberó uno.
 */
export async function liberarCanjeActivo(input: {
  tx: Transaccion;
  organizationId: string;
  orderId: string;
  actorUserId: string;
  motivo: "cancelado" | "borrador";
}): Promise<boolean> {
  const { tx, organizationId, orderId, actorUserId, motivo } = input;
  const [activo] = await tx.select().from(promoRedemption).where(scoped(
    promoRedemption.organizationId, organizationId,
    eq(promoRedemption.orderId, orderId), eq(promoRedemption.status, "activo"),
  )).limit(1).for("update");
  let libero = false;
  if (activo) {
    await tx.select({ id: schema.promoCode.id }).from(schema.promoCode).where(scoped(
      schema.promoCode.organizationId, organizationId, eq(schema.promoCode.id, activo.promoId),
    )).limit(1).for("update");
    const [liberado] = await tx.update(promoRedemption).set({
      status: "liberado",
      releasedAt: sql`clock_timestamp()`,
      releasedByUserId: actorUserId,
      releaseReason: motivo,
    }).where(scoped(
      promoRedemption.organizationId, organizationId,
      eq(promoRedemption.id, activo.id), eq(promoRedemption.status, "activo"),
    )).returning({ id: promoRedemption.id });
    libero = Boolean(liberado);
  }
  const activosAward = await tx.select({ id: promoAward.id, promoId: promoAward.promoId }).from(promoAward)
    .where(scoped(promoAward.organizationId, organizationId, eq(promoAward.orderId, orderId), eq(promoAward.status, "activo")))
    .orderBy(promoAward.promoId).for("update");
  if (activosAward.length > 0) {
    const promoIds = [...new Set(activosAward.map((a) => a.promoId))].sort();
    for (const promoId of promoIds) {
      await tx.select({ id: schema.promoCode.id }).from(schema.promoCode).where(scoped(
        schema.promoCode.organizationId, organizationId, eq(schema.promoCode.id, promoId),
      )).limit(1).for("update");
    }
    for (const activoAward of activosAward) {
      const [liberado] = await tx.update(promoAward).set({
        status: "liberado",
        releasedAt: sql`clock_timestamp()`,
        releasedByUserId: actorUserId,
        releaseReason: motivo,
      }).where(scoped(
        promoAward.organizationId, organizationId,
        eq(promoAward.id, activoAward.id), eq(promoAward.status, "activo"),
      )).returning({ id: promoAward.id });
      if (liberado) libero = true;
    }
  }
  return libero;
}

/** ¿El pedido ya tuvo canjes activos (094 o 117)? */
export async function tieneCanjeActivo(db: Lector, organizationId: string, orderId: string): Promise<boolean> {
  const [fila, filaAward] = await Promise.all([
    db.select({ id: promoRedemption.id }).from(promoRedemption).where(scoped(
      promoRedemption.organizationId, organizationId,
      eq(promoRedemption.orderId, orderId), eq(promoRedemption.status, "activo"),
    )).limit(1),
    db.select({ id: promoAward.id }).from(promoAward).where(scoped(
      promoAward.organizationId, organizationId,
      eq(promoAward.orderId, orderId), eq(promoAward.status, "activo"),
    )).limit(1),
  ]);
  return Boolean(fila || filaAward);
}

