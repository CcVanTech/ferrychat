/**
 * 094 — Códigos de descuento: lógica PURA (sin React ni base de datos).
 *
 * Reglas de negocio que comparten servidor y UI:
 * - Normalización del código: sin espacios, mayúsculas; 2–30 [A-Z0-9_-].
 * - Elegibilidad: todo el catálogo, productos directos y nodos de familia con
 *   TODA su descendencia actual a cualquier profundidad; la unión no duplica
 *   el descuento (un producto se descuenta una sola vez).
 * - Dinero en unidades menores enteras con BigInt en los productos: descuento
 *   total sobre la base elegible (porcentaje en puntos base redondeado a la
 *   unidad menor con mitades hacia arriba; fijo limitado a la base elegible),
 *   repartido proporcionalmente por línea con partes enteras + mayores
 *   residuos y desempate estable por `inventoryItemId` ascendente (nunca por el
 *   orden visual), sin exceder la base de cada línea. Cada línea calcula su IVA
 *   sobre su base neta (mitades hacia arriba). El total descuenta antes de IVA.
 */

import { estadoDeVentana } from "@/lib/promos-fechas";

export type TipoPromo = "percent" | "fixed";

export type FamiliaParaPromo = { id: string; parentId: string | null };

export type LineaParaPromo = {
  /** Identificador del renglón del pedido (puede cambiar al reeditar líneas). */
  lineId: string;
  inventoryItemId: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number | null;
  familyId: string | null;
};

export type PromoParaCotizar = {
  id: string;
  code: string;
  /** 117 — nombre visible (descripción) de la promoción, si existe. */
  description?: string | null;
  kind: TipoPromo;
  percentBps: number | null;
  fixedValueMinor: number | null;
  currency: string | null;
  appliesToAll: boolean;
  itemIds: readonly string[];
  familyIds: readonly string[];
  /** 117 — configuración ampliada; ausente en llamadas y legados 094. */
  origin?: "codigo" | "automatica";
  fixedScope?: "global" | "linea" | null;
  perCustomerLimit?: number | null;
  customerUses?: number;
  minimumEligibleMinor?: number | null;
  categoryIds?: readonly string[];
  exclusionItemIds?: readonly string[];
  exclusionFamilyIds?: readonly string[];
  exclusionCategoryIds?: readonly string[];
  active: boolean;
  validFrom: string | null;
  validTo: string | null;
  timeZone: string;
  maxUses: number | null;
  /** Canjes activos al momento de evaluar. */
  uses: number;
};

export type LineaCotizadaPromo = {
  lineId: string;
  inventoryItemId: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number | null;
  eligible: boolean;
  baseMinor: number;
  discountMinor: number;
  netBaseMinor: number;
  taxMinor: number;
};

export type CotizacionPromoOk = {
  ok: true;
  promoId: string;
  code: string;
  kind: TipoPromo;
  percentBps: number | null;
  fixedValueMinor: number | null;
  currency: string;
  lines: LineaCotizadaPromo[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  /** Huella canónica de los datos materiales (el servidor la resume en un token). */
  huella: string;
};

export type MotivoRechazoPromo =
  | "no_existe"
  | "pausada"
  | "aun_no"
  | "vencida"
  | "agotado"
  | "moneda_incompatible"
  | "sin_lineas"
  | "sin_lineas_elegibles"
  | "sin_beneficio";

export type CotizacionPromo =
  | CotizacionPromoOk
  | { ok: false; motivo: MotivoRechazoPromo; mensaje: string };

export const MENSAJE_RECHAZO_PROMO: Record<MotivoRechazoPromo, string> = {
  no_existe: "Ese código no existe en este negocio.",
  pausada: "Ese código está pausado.",
  aun_no: "Ese código todavía no está vigente.",
  vencida: "Ese código ya venció.",
  agotado: "Ese código ya llegó a su límite de usos.",
  moneda_incompatible: "Ese código es de otra moneda y no se convierte: no aplica a este pedido.",
  sin_lineas: "El pedido no tiene artículos a los que aplicar el código.",
  sin_lineas_elegibles: "El código no aplica a ningún artículo de este pedido.",
  sin_beneficio: "El código no genera un descuento mayor que cero en este pedido.",
};

export const CODIGO_PROMO_MIN = 2;
export const CODIGO_PROMO_MAX = 30;
const FORMA_CODIGO = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;

/** Normaliza un código tecleado: quita todo espacio y pasa a mayúsculas. */
export function normalizarCodigo(codigo: string): string {
  return codigo.replace(/\s+/g, "").toUpperCase();
}

export function codigoPromoValido(codigo: string): boolean {
  return FORMA_CODIGO.test(codigo) && codigo.length >= CODIGO_PROMO_MIN && codigo.length <= CODIGO_PROMO_MAX;
}

/** Texto de porcentaje («12,5», «10», «0.01») → puntos base; `null` si no es válido. */
export function parsearPorcentajeABps(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(limpio);
  if (!m) return null;
  const enteros = Number(m[1]);
  const decimales = (m[2] ?? "").padEnd(2, "0");
  const bps = enteros * 100 + Number(decimales);
  if (!Number.isSafeInteger(bps) || bps < 1 || bps > 10_000) return null;
  return bps;
}

export function textoPorcentajeDeBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isSafeInteger(bps)) return "";
  return `${(bps / 100).toString().replace(".", ",")} %`;
}

/**
 * Conjunto de familias cubiertas: cada nodo seleccionado más todos sus
 * descendientes actuales (sin límite de niveles; robusto ante ciclos y datos
 * corruptos). No incluye ancestros ni ramas hermanas.
 */
export function familiasCubiertas(
  familias: readonly FamiliaParaPromo[],
  seleccionadas: readonly string[],
): Set<string> {
  const cubiertas = new Set<string>(seleccionadas);
  if (seleccionadas.length === 0) return cubiertas;
  const hijos = new Map<string, string[]>();
  for (const f of familias) {
    if (!f.parentId) continue;
    const lista = hijos.get(f.parentId);
    if (lista) lista.push(f.id);
    else hijos.set(f.parentId, [f.id]);
  }
  const pila = [...seleccionadas];
  while (pila.length > 0) {
    const actual = pila.pop()!;
    const ramas = hijos.get(actual);
    if (!ramas) continue;
    for (const hija of ramas) {
      if (cubiertas.has(hija)) continue;
      cubiertas.add(hija);
      pila.push(hija);
    }
  }
  return cubiertas;
}

/** ¿El código cubre esta línea? Directo, por familia/nodo, o todo el catálogo. */
export function cubreLineaPromo(
  promo: Pick<PromoParaCotizar, "appliesToAll" | "itemIds"> & { itemIds: readonly string[] },
  linea: { inventoryItemId: string; familyId: string | null },
  familiasSeleccionadas: ReadonlySet<string>,
): boolean {
  if (promo.appliesToAll) return true;
  if (promo.itemIds.includes(linea.inventoryItemId)) return true;
  return linea.familyId !== null && familiasSeleccionadas.has(linea.familyId);
}

function mitadArriba(numerador: bigint, denominador: bigint): bigint {
  if (numerador < 0n || denominador <= 0n) throw new Error("Redondeo inválido");
  return (numerador + denominador / 2n) / denominador;
}

function seguro(n: bigint, contexto: string): number {
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`${contexto}: importe fuera del rango seguro`);
  }
  return Number(n);
}

/** IVA de una base en unidades menores, redondeo mitad hacia arriba exacto. */
export function ivaMitadArriba(baseMinor: number, taxRateBps: number | null): number {
  if (taxRateBps === null) return 0;
  if (!Number.isSafeInteger(baseMinor) || baseMinor < 0) throw new Error("Base de IVA inválida");
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > 10_000) {
    throw new Error("Tasa de IVA inválida");
  }
  return seguro(mitadArriba(BigInt(baseMinor) * BigInt(taxRateBps), 10_000n), "IVA");
}

/**
 * Reparte un descuento total `objetivo` entre bases elegibles:
 * 1) parte entera proporcional `floor(objetivo * base / total)`;
 * 2) cada unidad restante va a los mayores residuos (sin repetir línea), con
 *    desempate estable por `inventoryItemId`/`lineId` ascendente;
 * 3) nunca se excede la base de una línea.
 * Devuelve un arreglo alineado a `lineas` (0 en no elegibles).
 */
export function repartirDescuento(
  lineas: readonly LineaParaPromo[],
  elegibles: readonly boolean[],
  bases: readonly number[],
  objetivo: number,
): number[] {
  if (!Number.isSafeInteger(objetivo) || objetivo < 0) throw new Error("Descuento inválido");
  const totalElegible = bases.reduce((s, b, i) => s + (elegibles[i] ? b : 0), 0);
  if (objetivo > totalElegible) throw new Error("El descuento excede la base elegible");
  const resultado = lineas.map(() => 0);
  if (objetivo === 0 || totalElegible === 0) return resultado;

  const E = BigInt(totalElegible);
  const D = BigInt(objetivo);
  const orden = lineas
    .map((linea, i) => ({ i, item: linea.inventoryItemId, lineId: linea.lineId }))
    .filter(({ i }) => elegibles[i] && bases[i]! > 0)
    .sort((a, b) => (a.item < b.item ? -1 : a.item > b.item ? 1 : a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0));

  const partes = new Map<number, { floor: bigint; rem: bigint; base: bigint }>();
  let sumaFloors = 0n;
  for (const { i } of orden) {
    const base = BigInt(bases[i]!);
    const producto = D * base;
    const floor = producto / E;
    const rem = producto % E;
    partes.set(i, { floor, rem, base });
    sumaFloors += floor;
  }
  let restante = D - sumaFloors;
  const porResiduo = [...orden].sort((a, b) => {
    const ra = partes.get(a.i)!.rem;
    const rb = partes.get(b.i)!.rem;
    if (ra !== rb) return ra > rb ? -1 : 1;
    return a.item < b.item ? -1 : a.item > b.item ? 1 : a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0;
  });
  const asignado = new Map<number, bigint>();
  for (const { i } of orden) asignado.set(i, partes.get(i)!.floor);
  for (const { i } of porResiduo) {
    if (restante <= 0n) break;
    const p = partes.get(i)!;
    const actual = asignado.get(i)!;
    if (actual >= p.base) continue;
    // Solo las líneas con residuo positivo reciben unidad; si el residuo es 0
    // la parte entera ya es exacta y no debe crecer.
    if (p.rem === 0n) continue;
    asignado.set(i, actual + 1n);
    restante -= 1n;
  }
  if (restante !== 0n) throw new Error("No se pudo repartir el descuento exactamente");
  for (const { i } of orden) resultado[i] = seguro(asignado.get(i)!, "Descuento por línea");
  return resultado;
}

function validarLinea(linea: LineaParaPromo, indice: number): number {
  if (!linea.inventoryItemId || !linea.lineId) throw new Error(`Línea ${indice} sin identidad`);
  if (!Number.isSafeInteger(linea.quantity) || linea.quantity <= 0) {
    throw new Error(`Cantidad inválida en línea ${indice}`);
  }
  if (!Number.isSafeInteger(linea.unitPriceMinor) || linea.unitPriceMinor < 0) {
    throw new Error(`Precio inválido en línea ${indice}`);
  }
  if (linea.taxRateBps !== null && (!Number.isInteger(linea.taxRateBps) || linea.taxRateBps < 0 || linea.taxRateBps > 10_000)) {
    throw new Error(`Tasa de IVA inválida en línea ${indice}`);
  }
  return seguro(BigInt(linea.unitPriceMinor) * BigInt(linea.quantity), "Base de línea");
}

function huellaDeCotizacion(datos: Omit<CotizacionPromoOk, "huella">): string {
  const lineas = datos.lines
    .map((l) => ({
      inventoryItemId: l.inventoryItemId,
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      taxRateBps: l.taxRateBps,
      eligible: l.eligible,
      baseMinor: l.baseMinor,
      discountMinor: l.discountMinor,
      netBaseMinor: l.netBaseMinor,
      taxMinor: l.taxMinor,
    }))
    .sort((a, b) => (a.inventoryItemId < b.inventoryItemId ? -1 : a.inventoryItemId > b.inventoryItemId ? 1 : 0));
  return JSON.stringify({
    v: 1,
    promoId: datos.promoId,
    code: datos.code,
    kind: datos.kind,
    percentBps: datos.percentBps,
    fixedValueMinor: datos.fixedValueMinor,
    currency: datos.currency,
    subtotalMinor: datos.subtotalMinor,
    discountMinor: datos.discountMinor,
    taxMinor: datos.taxMinor,
    totalMinor: datos.totalMinor,
    lines: lineas,
  });
}

/**
 * Evalúa un código sobre las líneas de un pedido. `ahora` es el único
 * instante de evaluación de vigencia; `currency` es la moneda del pedido.
 * Lanza ante datos estructuralmente inválidos (no se esperan: los valida el
 * borde); los rechazos de negocio salen como `{ ok: false, motivo }`.
 */
export function cotizarPromo(input: {
  promo: PromoParaCotizar;
  lineas: readonly LineaParaPromo[];
  currency: string;
  ahora: Date;
  familias: readonly FamiliaParaPromo[];
}): CotizacionPromo {
  const { promo, lineas, currency, ahora, familias } = input;

  if (!promo.active) return { ok: false, motivo: "pausada", mensaje: MENSAJE_RECHAZO_PROMO.pausada };
  const ventana = estadoDeVentana(promo, ahora);
  if (ventana) return { ok: false, motivo: ventana, mensaje: MENSAJE_RECHAZO_PROMO[ventana] };
  if (promo.kind === "fixed") {
    if (!promo.fixedValueMinor || promo.fixedValueMinor <= 0 || !Number.isSafeInteger(promo.fixedValueMinor)) return { ok: false, motivo: "sin_beneficio", mensaje: MENSAJE_RECHAZO_PROMO.sin_beneficio };
    if (!promo.currency) return { ok: false, motivo: "moneda_incompatible", mensaje: MENSAJE_RECHAZO_PROMO.moneda_incompatible };
    if (promo.currency !== currency) return { ok: false, motivo: "moneda_incompatible", mensaje: MENSAJE_RECHAZO_PROMO.moneda_incompatible };
  } else {
    if (!promo.percentBps || !Number.isInteger(promo.percentBps) || promo.percentBps < 1 || promo.percentBps > 10_000) {
      return { ok: false, motivo: "sin_beneficio", mensaje: MENSAJE_RECHAZO_PROMO.sin_beneficio };
    }
  }
  if (promo.maxUses !== null) {
    if (!Number.isInteger(promo.maxUses) || promo.maxUses < 0) return { ok: false, motivo: "agotado", mensaje: MENSAJE_RECHAZO_PROMO.agotado };
    if (promo.uses >= promo.maxUses) return { ok: false, motivo: "agotado", mensaje: MENSAJE_RECHAZO_PROMO.agotado };
  }
  if (lineas.length === 0) return { ok: false, motivo: "sin_lineas", mensaje: MENSAJE_RECHAZO_PROMO.sin_lineas };

  const cobertura = familiasCubiertas(familias, promo.familyIds);
  const bases = lineas.map((l, i) => validarLinea(l, i));
  const elegibles = lineas.map((l) => cubreLineaPromo(promo, l, cobertura));
  if (!elegibles.some(Boolean)) {
    return { ok: false, motivo: "sin_lineas_elegibles", mensaje: MENSAJE_RECHAZO_PROMO.sin_lineas_elegibles };
  }
  const totalElegible = bases.reduce((s, b, i) => s + (elegibles[i] ? b : 0), 0);
  const subtotalMinor = seguro(bases.reduce((s, b) => s + BigInt(b), 0n), "Subtotal");
  if (totalElegible <= 0) return { ok: false, motivo: "sin_beneficio", mensaje: MENSAJE_RECHAZO_PROMO.sin_beneficio };

  let objetivo: number;
  if (promo.kind === "percent") {
    objetivo = seguro(mitadArriba(BigInt(totalElegible) * BigInt(promo.percentBps!), 10_000n), "Descuento");
  } else {
    objetivo = Math.min(promo.fixedValueMinor!, totalElegible);
  }
  if (objetivo <= 0) return { ok: false, motivo: "sin_beneficio", mensaje: MENSAJE_RECHAZO_PROMO.sin_beneficio };

  const descuentos = repartirDescuento(lineas, elegibles, bases, objetivo);
  const lines: LineaCotizadaPromo[] = lineas.map((linea, i) => {
    const baseMinor = bases[i]!;
    const discountMinor = descuentos[i]!;
    const netBaseMinor = baseMinor - discountMinor;
    const taxMinor = ivaMitadArriba(netBaseMinor, linea.taxRateBps);
    return {
      lineId: linea.lineId,
      inventoryItemId: linea.inventoryItemId,
      quantity: linea.quantity,
      unitPriceMinor: linea.unitPriceMinor,
      taxRateBps: linea.taxRateBps,
      eligible: elegibles[i]!,
      baseMinor,
      discountMinor,
      netBaseMinor,
      taxMinor,
    };
  });
  const discountMinor = seguro(lines.reduce((s, l) => s + BigInt(l.discountMinor), 0n), "Descuento");
  if (discountMinor !== objetivo) throw new Error("El reparto del descuento no cuadra");
  const taxMinor = seguro(lines.reduce((s, l) => s + BigInt(l.taxMinor), 0n), "IVA");
  const totalMinor = seguro(BigInt(subtotalMinor) - BigInt(discountMinor) + BigInt(taxMinor), "Total");

  const datos: Omit<CotizacionPromoOk, "huella"> = {
    ok: true,
    promoId: promo.id,
    code: promo.code,
    kind: promo.kind,
    percentBps: promo.kind === "percent" ? promo.percentBps : null,
    fixedValueMinor: promo.kind === "fixed" ? promo.fixedValueMinor : null,
    currency,
    lines,
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor,
  };
  return { ...datos, huella: huellaDeCotizacion(datos) };
}

export function etiquetaDescuentoPromo(
  promo: Pick<PromoDto, "kind" | "percentBps" | "fixedValueMinor" | "currency">,
  dinero: (minor: number, currency: string | null) => string,
): string {
  if (promo.kind === "percent") return textoPorcentajeDeBps(promo.percentBps);
  return dinero(promo.fixedValueMinor ?? 0, promo.currency);
}

export function textoAlcancePromo(
  promo: Pick<PromoDto, "appliesToAll" | "itemIds" | "familyIds">,
  familias: ReadonlyArray<{ id: string; name: string; parentId: string | null }>,
): string {
  if (promo.appliesToAll) return "Todo el catálogo";
  const partes: string[] = [];
  if (promo.familyIds.length > 0) {
    const nombres = promo.familyIds
      .map((id) => familias.find((f) => f.id === id)?.name)
      .filter((n): n is string => Boolean(n));
    partes.push(`${promo.familyIds.length} ${promo.familyIds.length === 1 ? "familia" : "familias"}${nombres.length ? `: ${nombres.join(", ")}` : ""}`);
  }
  if (promo.itemIds.length > 0) {
    partes.push(`${promo.itemIds.length} ${promo.itemIds.length === 1 ? "producto" : "productos"}`);
  }
  return partes.length ? partes.join(" · ") : "Sin artículos seleccionados";
}

/** DTO de promoción que comparten API y UI. */
export type PromoDto = {
  id: string;
  code: string;
  description: string | null;
  network: string | null;
  kind: TipoPromo;
  percentBps: number | null;
  fixedValueMinor: number | null;
  currency: string | null;
  appliesToAll: boolean;
  itemIds: string[];
  familyIds: string[];
  /** 117 — campos de la política persistida; los legados conservan valores conservadores. */
  origin?: "codigo" | "automatica";
  fixedScope?: "global" | "linea" | null;
  perCustomerLimit?: number | null;
  minimumEligibleMinor?: number | null;
  categoryIds?: string[];
  exclusionItemIds?: string[];
  exclusionFamilyIds?: string[];
  exclusionCategoryIds?: string[];
  active: boolean;
  validFrom: string | null;
  validTo: string | null;
  timeZone: string;
  maxUses: number | null;
  /** Canjes activos en este momento. */
  uses: number;
  /** true si existe algún canje histórico (activo o liberado): no se borra. */
  hasHistory: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PromoLineaDto = {
  lineId: string;
  inventoryItemId: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number | null;
  eligible: boolean;
  baseMinor: number;
  discountMinor: number;
  netBaseMinor: number;
  taxMinor: number;
};

export type PromoGanadorLineaDto = {
  lineId: string;
  promoId: string;
  code: string;
  nombre?: string | null;
  origin: "codigo" | "automatica";
  discountMinor: number;
};

export type PromoDescarteDto = {
  promoId: string;
  code: string;
  nombre?: string | null;
  origin: "codigo" | "automatica";
  motivo: string;
  mensaje: string;
};

export type PromoPreviewDto =
  | {
      status: "valida";
      code: string;
      kind: TipoPromo;
      percentBps: number | null;
      fixedValueMinor: number | null;
      currency: string;
      lines: PromoLineaDto[];
      subtotalMinor: number;
      discountMinor: number;
      taxMinor: number;
      totalMinor: number;
      previewToken: string;
      /** 117 — avisos y detalle por línea (sin costos ni márgenes). */
      requiereAutorizacion?: boolean;
      ganadoresPorLinea?: PromoGanadorLineaDto[];
      descartes?: PromoDescarteDto[];
    }
  | { status: "invalida"; code: string; motivo: MotivoRechazoPromo; mensaje: string };

export type PromoRedemptionDto = {
  id: string;
  promoId: string;
  code: string;
  kind: TipoPromo;
  percentBps: number | null;
  fixedValueMinor: number | null;
  currency: string;
  cycle: number;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  lines: PromoLineaDto[];
  status: "activo" | "liberado";
  createdAt: string;
  releasedAt: string | null;
  releaseReason: "cancelado" | "borrador" | null;
};
