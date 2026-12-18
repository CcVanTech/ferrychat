/** Códigos de descuento. Puro: la misma cuenta sirve al servidor y a la pantalla. Dinero en centavos. */

export type TipoPromo = "percent" | "fixed";

export type PromoCalculo = {
  kind: TipoPromo;
  /** Porcentaje en puntos base (1500 = 15 %) o dólares en centavos. */
  valueMinor: number;
  appliesToAll: boolean;
  itemIds: readonly string[];
  /** Familias y subfamilias elegidas; marcar una familia incluye sus subfamilias (ver `expandirFamilias`). */
  familyIds?: readonly string[];
};

type LineaPromo = { itemId: string; familyId?: string | null };

/** ¿El código cubre esta línea? Producto elegido, o su familia/subfamilia, o todo el catálogo. */
export function cubreLinea(promo: PromoCalculo, l: LineaPromo): boolean {
  return promo.appliesToAll || promo.itemIds.includes(l.itemId) || (!!l.familyId && !!promo.familyIds?.includes(l.familyId));
}

/** Las familias elegidas más las subfamilias de cada familia elegida (también las que se creen después). */
export function expandirFamilias(
  familias: ReadonlyArray<{ id: string; parentId: string | null }>, elegidas: readonly string[]
): string[] {
  const set = new Set(elegidas);
  for (const f of familias) if (f.parentId && set.has(f.parentId)) set.add(f.id);
  return [...set];
}

/** Texto de «Aplica a»: «Todo el catálogo», «Familia: Pinturas», «3 productos»… */
export function textoAplicaA(
  promo: { appliesToAll: boolean; itemIds: readonly string[]; familyIds?: readonly string[] },
  familias: ReadonlyArray<{ id: string; name: string; parentId: string | null }>
): string {
  if (promo.appliesToAll) return "Todo el catálogo";
  const partes: string[] = [];
  const elegidas = (promo.familyIds ?? []).map((id) => familias.find((x) => x.id === id)).filter((x) => !!x);
  const madres = elegidas.filter((x) => !x.parentId).map((x) => x.name);
  const subs = elegidas.filter((x) => x.parentId).map((x) => `${familias.find((m) => m.id === x.parentId)?.name ?? ""} › ${x.name}`);
  if (madres.length) partes.push(`${madres.length > 1 ? "Familias" : "Familia"}: ${madres.join(", ")}`);
  if (subs.length) partes.push(`${subs.length > 1 ? "Subfamilias" : "Subfamilia"}: ${subs.join(", ")}`);
  if (promo.itemIds.length) partes.push(`${promo.itemIds.length} ${promo.itemIds.length === 1 ? "producto" : "productos"}`);
  return partes.join(" · ") || "Sin productos";
}

/**
 * Descuento de cada línea (mismo orden que `lineas`). Solo entran las líneas
 * que cubre el código y nunca se descuenta más de lo que vale la línea.
 */
export function descuentoPorLinea(
  lineas: ReadonlyArray<{ itemId: string; familyId?: string | null; subtotalMinor: number }>,
  promo: PromoCalculo
): number[] {
  // Un producto que cae en varias reglas del mismo código se descuenta una sola vez.
  const base = lineas.map((l) => (cubreLinea(promo, l) ? l.subtotalMinor : 0));
  const total = base.reduce((s, x) => s + x, 0);
  if (total <= 0) return lineas.map(() => 0);
  if (promo.kind === "percent") {
    return base.map((b) => Math.min(b, Math.round((b * promo.valueMinor) / 10_000)));
  }
  const tope = Math.min(promo.valueMinor, total);
  let repartido = 0;
  const ultimo = base.map((b, i) => (b > 0 ? i : -1)).filter((i) => i >= 0).at(-1);
  return base.map((b, i) => {
    if (b <= 0) return 0;
    const parte = i === ultimo ? tope - repartido : Math.min(b, Math.floor((b * tope) / total));
    repartido += parte;
    return Math.min(b, Math.max(0, parte));
  });
}

export type MotivoRechazo = "inactivo" | "aun_no" | "vencido" | "agotado" | "sin_productos";

export const MENSAJE_RECHAZO_PROMO: Record<MotivoRechazo, string> = {
  inactivo: "Ese código está pausado.",
  aun_no: "Ese código todavía no está vigente.",
  vencido: "Ese código ya venció.",
  agotado: "Ese código ya llegó a su límite de usos.",
  sin_productos: "El código no aplica a ningún producto de este pedido.",
};

/** `null` = se puede usar. `hoy` es AAAA-MM-DD; `usos` son los pedidos vigentes que ya lo usaron. */
export function rechazoDeCodigo(
  promo: PromoCalculo & { active: boolean; validFrom: string | null; validTo: string | null; maxUses: number | null },
  ctx: { hoy: string; usos: number; itemIdsDelPedido: readonly string[]; lineasDelPedido?: readonly LineaPromo[] }
): MotivoRechazo | null {
  if (!promo.active) return "inactivo";
  if (promo.validFrom && ctx.hoy < promo.validFrom) return "aun_no";
  if (promo.validTo && ctx.hoy > promo.validTo) return "vencido";
  if (promo.maxUses !== null && ctx.usos >= promo.maxUses) return "agotado";
  const lineas = ctx.lineasDelPedido ?? ctx.itemIdsDelPedido.map((itemId) => ({ itemId }));
  if (!lineas.some((l) => cubreLinea(promo, l))) return "sin_productos";
  return null;
}

export const normalizarCodigo = (c: string) => c.trim().toUpperCase().replace(/\s+/g, "");

/** "15 %" o el monto fijo con su formato. */
export function etiquetaDescuento(kind: TipoPromo, valueMinor: number, dinero: (c: number) => string): string {
  return kind === "percent" ? `${(valueMinor / 100).toString().replace(".", ",")} %` : dinero(valueMinor);
}
