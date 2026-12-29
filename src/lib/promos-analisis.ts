import { familiasCubiertas } from "@/lib/promos";

/**
 * 117 — Análisis antes de guardar una promoción: avisos por artículo elegible
 * con precio/costo actuales. Puro: no consulta BD ni expone datos a terceros.
 * El cálculo es antes de IVA y consistente con el motor 117; nunca presenta
 * una estimación como pérdida segura ni garantiza márgenes.
 */

export const SUPUESTOS_ANALISIS = {
  monto_global:
    "El monto fijo por pedido se reparte entre todos los artículos elegibles; se estima para este artículo como única línea elegible y 1 unidad.",
  monto_linea:
    "El monto fijo por línea no se multiplica por cantidad; se estima para 1 unidad por línea.",
  minimo:
    "La compra mínima se evalúa sobre el total elegible del pedido; se asume que el pedido alcanza el mínimo.",
} as const;

export type SupuestoAnalisis = keyof typeof SUPUESTOS_ANALISIS;

export type PromoAnalisisConfig = {
  kind: "percent" | "fixed";
  percentBps?: number | null;
  fixedValueMinor?: number | null;
  currency?: string | null;
  fixedScope?: "global" | "linea" | null;
  appliesToAll: boolean;
  itemIds: string[];
  familyIds: string[];
  categoryIds: string[];
  excludeItemIds: string[];
  excludeFamilyIds: string[];
  excludeCategoryIds: string[];
  minimumEligibleMinor?: number | null;
};

export type ItemAnalisis = {
  id: string;
  sku: string;
  name: string;
  active: boolean;
  priceMinor: number;
  costMinor: number | null;
  familyId: string | null;
  categoryId: string | null;
};

export type AvisoProductoAnalisis = {
  id: string;
  sku: string;
  name: string;
  active: boolean;
  priceMinor: number;
  costMinor: number;
  baseMinor: number;
  discountMinor: number;
  netBaseMinor: number;
  /** Neto antes de IVA menos costo: negativo = por debajo del costo; 0 = margen cero. */
  differenceMinor: number;
  severity: "perdida" | "margen_cero";
  estimated: boolean;
  assumptions: string[];
  /** El precio normal (sin descuento) ya estaba por debajo del costo. */
  priceBelowCostWithoutDiscount: boolean;
};

export type ExcluidoIndividualAnalisis = { id: string; sku: string; name: string };

export type ResultadoAvisosPromocion = {
  sinEstimacion: string | null;
  supuestos: string[];
  avisos: AvisoProductoAnalisis[];
  excluidosIndividuales: ExcluidoIndividualAnalisis[];
  totalElegibles: number;
  totalSinCosto: number;
  totalPerdida: number;
  totalMargenCero: number;
};

export type RespuestaAnalisisPromocion = ResultadoAvisosPromocion & {
  pagina: number;
  porPagina: number;
  siguiente: number | null;
};

const mitadArriba = (base: number, bps: number): number =>
  Number((BigInt(base) * BigInt(bps) + 5000n) / 10000n);

/** Descuento unitario (cantidad 1) del motor 117, antes de IVA y con mitades hacia arriba. */
export function descuentoUnitarioAnalisis(config: PromoAnalisisConfig, baseMinor: number): number {
  if (baseMinor <= 0) return 0;
  if (config.kind === "percent") {
    const bps = config.percentBps ?? 0;
    if (bps <= 0) return 0;
    return Math.min(baseMinor, Math.max(0, mitadArriba(baseMinor, bps)));
  }
  const fijo = config.fixedValueMinor ?? 0;
  if (fijo <= 0) return 0;
  return Math.min(baseMinor, fijo);
}

function supuestosDeConfig(config: PromoAnalisisConfig): SupuestoAnalisis[] {
  const supuestos: SupuestoAnalisis[] = [];
  if (config.kind === "fixed") {
    supuestos.push(config.fixedScope === "linea" ? "monto_linea" : "monto_global");
  }
  if ((config.minimumEligibleMinor ?? 0) > 0) supuestos.push("minimo");
  return supuestos;
}

export function evaluarAvisosPromocion(input: {
  items: readonly ItemAnalisis[];
  familias: readonly { id: string; parentId: string | null }[];
  catalogCurrency: string;
  config: PromoAnalisisConfig;
}): ResultadoAvisosPromocion {
  const { items, familias, catalogCurrency, config } = input;
  const supuestosCodigos = supuestosDeConfig(config);
  const supuestos = supuestosCodigos.map((c) => SUPUESTOS_ANALISIS[c]);
  const estimated = supuestosCodigos.length > 0;

  if (config.kind === "fixed" && config.currency && config.currency !== catalogCurrency) {
    return {
      sinEstimacion: "El monto fijo es de otra moneda que la del catálogo: no se estima la pérdida ni el margen.",
      supuestos: [],
      avisos: [],
      excluidosIndividuales: items
        .filter((i) => config.excludeItemIds.includes(i.id))
        .map((i) => ({ id: i.id, sku: i.sku, name: i.name })),
      totalElegibles: 0,
      totalSinCosto: 0,
      totalPerdida: 0,
      totalMargenCero: 0,
    };
  }

  const incluyeItems = new Set(config.itemIds);
  const incluyeFamilias = familiasCubiertas(familias, config.familyIds);
  const incluyeCategorias = new Set(config.categoryIds);
  const excluyeItems = new Set(config.excludeItemIds);
  const excluyeFamilias = familiasCubiertas(familias, config.excludeFamilyIds);
  const excluyeCategorias = new Set(config.excludeCategoryIds);

  const esElegible = (item: ItemAnalisis): boolean => {
    const incluido = config.appliesToAll
      || incluyeItems.has(item.id)
      || (item.familyId !== null && incluyeFamilias.has(item.familyId))
      || (item.categoryId !== null && incluyeCategorias.has(item.categoryId));
    if (!incluido) return false;
    const excluido = excluyeItems.has(item.id)
      || (item.familyId !== null && excluyeFamilias.has(item.familyId))
      || (item.categoryId !== null && excluyeCategorias.has(item.categoryId));
    return !excluido;
  };

  let totalElegibles = 0;
  let totalSinCosto = 0;
  const avisos: AvisoProductoAnalisis[] = [];

  for (const item of items) {
    if (!esElegible(item)) continue;
    totalElegibles++;
    if (item.costMinor === null) {
      // Sin costo no se estima ni se bloquea; distinto de costo 0 (conocido).
      totalSinCosto++;
      continue;
    }
    const baseMinor = item.priceMinor;
    const discountMinor = descuentoUnitarioAnalisis(config, baseMinor);
    const netBaseMinor = baseMinor - discountMinor;
    const differenceMinor = netBaseMinor - item.costMinor;
    if (differenceMinor > 0) continue;
    avisos.push({
      id: item.id,
      sku: item.sku,
      name: item.name,
      active: item.active,
      priceMinor: item.priceMinor,
      costMinor: item.costMinor,
      baseMinor,
      discountMinor,
      netBaseMinor,
      differenceMinor,
      severity: differenceMinor < 0 ? "perdida" : "margen_cero",
      estimated,
      assumptions: supuestos,
      priceBelowCostWithoutDiscount: item.priceMinor < item.costMinor,
    });
  }

  avisos.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === "perdida" ? -1 : 1;
    return a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : a.id < b.id ? -1 : 1;
  });

  return {
    sinEstimacion: null,
    supuestos,
    avisos,
    excluidosIndividuales: items
      .filter((i) => excluyeItems.has(i.id))
      .map((i) => ({ id: i.id, sku: i.sku, name: i.name })),
    totalElegibles,
    totalSinCosto,
    totalPerdida: avisos.filter((a) => a.severity === "perdida").length,
    totalMargenCero: avisos.filter((a) => a.severity === "margen_cero").length,
  };
}

export function paginarAnalisis(
  resultado: ResultadoAvisosPromocion, pagina: number, porPagina: number,
): RespuestaAnalisisPromocion {
  const inicio = (pagina - 1) * porPagina;
  const avisos = resultado.avisos.slice(inicio, inicio + porPagina);
  const siguiente = inicio + porPagina < resultado.avisos.length ? pagina + 1 : null;
  return { ...resultado, avisos, pagina, porPagina, siguiente };
}
