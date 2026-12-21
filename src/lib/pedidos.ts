/**
 * 080 — Totales de un pedido.
 *
 * Vive en `lib/` y no en `server/` porque la pantalla de Pedidos calcula el
 * total en el navegador: no puede arrastrar la BD al bundle.
 *
 * La regla del piloto, en una línea: **el borrador estima con el precio
 * vigente del artículo y el pedido confirmado muestra el snapshot congelado**.
 * El borrador guarda los renglones con `lineSubtotalMinor = 0` (todavía no hay
 * nada que congelar); sumar esos ceros es lo que dejaba la pantalla en
 * «USD 0.00» aunque las líneas tuvieran precio.
 *
 * Dinero en unidades menores enteras, como el resto del proyecto. El IVA se
 * redondea por renglón con la misma fórmula que la confirmación
 * (`src/server/orders/service.ts`), para que la estimación y el total
 * congelado no difieran por un centavo.
 */

export type LineaDePedido = {
  quantity: number;
  /** Precio vigente del catálogo; `null` si el renglón no tiene precio. */
  unitPriceMinor: number | null;
  /** Tasa en puntos base; `null` significa que no se calcula IVA. */
  taxRateBps: number | null;
  /** Snapshot del renglón; en borrador vale 0 y no debe usarse. */
  lineSubtotalMinor?: number | null;
  /** 094 — descuento repartido a la línea (antes de IVA); en borrador vale 0. */
  lineDiscountMinor?: number | null;
  lineTaxMinor?: number | null;
};

export type SnapshotDePedido = {
  subtotalMinor: number;
  /** 094 — descuento total antes de IVA; ausente en snapshots anteriores = 0. */
  discountMinor?: number;
  taxMinor: number;
  totalMinor: number;
};

export type TotalesDePedido = {
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  /** El total sale del precio vigente, no del snapshot congelado. */
  estimado: boolean;
  /** Algún renglón no tiene precio: el total todavía no es definitivo. */
  faltaPrecio: boolean;
  /** No hay renglones que sumar. */
  sinLineas: boolean;
};

/**
 * 080 — Normaliza un ID de pedido tecleado a mano. El prefijo `ord_` no se
 * toca (si no, `ord_` se volvería `0rd_`); las letras ambiguas del cuerpo se
 * corrigen como en Crockford: `o` → `0`, `i`/`l` → `1`, todo en minúsculas.
 *
 * Es solo una llave de búsqueda: los IDs ya guardados (los de 20 caracteres,
 * que pueden contener `o`, `i` o `l`) se siguen encontrando primero por
 * coincidencia exacta.
 */
export function normalizeOrderId(raw: string): string {
  const limpio = raw.trim().toLowerCase();
  const prefijo = "ord_";
  if (!limpio.startsWith(prefijo)) return limpio;
  const cuerpo = limpio.slice(prefijo.length).replace(/[oil]/g, (letra) =>
    letra === "o" ? "0" : "1"
  );
  return `${prefijo}${cuerpo}`;
}

const precioValido = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Misma fórmula que la confirmación: redondeo a unidad menor por renglón. */
export const ivaDe = (base: number, rateBps: number | null): number =>
  rateBps === null ? 0 : Math.round((base * rateBps) / 10_000);

/**
 * Un renglón con precio y subtotal congelado en 0 nunca se confirmó: es el de
 * un borrador cancelado (cancelOrder no recalcula nada). El 0 guardado es
 * «sin congelar», no «gratis»: se estima con el precio vigente del renglón.
 */
const sinCongelar = (linea: LineaDePedido): boolean =>
  (linea.lineSubtotalMinor ?? 0) === 0 && precioValido(linea.unitPriceMinor) && linea.unitPriceMinor > 0;

/**
 * Total de un renglón tal como se pinta: estimado en borrador, congelado en
 * cualquier estado posterior. `null` en borrador significa «no hay precio con
 * el que estimar», y la pantalla debe decirlo en vez de inventar un cero.
 */
export function totalDeLinea(
  linea: LineaDePedido,
  estado: string
): number | null {
  if (estado === "borrador" || sinCongelar(linea)) {
    if (!precioValido(linea.unitPriceMinor)) return null;
    const base = linea.unitPriceMinor * linea.quantity;
    if (!Number.isSafeInteger(base)) return null;
    // En borrador el descuento solo sale de la vista previa del código (no del snapshot de un ciclo previo).
    return base + ivaDe(base, linea.taxRateBps);
  }
  return (linea.lineSubtotalMinor ?? 0) - (linea.lineDiscountMinor ?? 0) + (linea.lineTaxMinor ?? 0);
}

/**
 * Totales del pedido. En borrador se estiman con el precio vigente; en
 * confirmado (o preparando/entregado/cancelado) manda el snapshot del pedido
 * y, si no llega, la suma de los renglones ya congelados.
 */
export function totalesDePedido(entrada: {
  estado: string;
  lineas: readonly LineaDePedido[];
  snapshot?: SnapshotDePedido | null;
}): TotalesDePedido {
  const { estado, lineas, snapshot } = entrada;
  const sinLineas = lineas.length === 0;

  const nuncaCongelado = !sinLineas && lineas.every(sinCongelar);
  if (estado !== "borrador" && !nuncaCongelado) {
    if (snapshot) {
      return {
        subtotalMinor: snapshot.subtotalMinor,
        discountMinor: snapshot.discountMinor ?? 0,
        taxMinor: snapshot.taxMinor,
        totalMinor: snapshot.totalMinor,
        estimado: false,
        faltaPrecio: false,
        sinLineas,
      };
    }
    const subtotalMinor = lineas.reduce(
      (suma, linea) => suma + (linea.lineSubtotalMinor ?? 0),
      0
    );
    const discountMinor = lineas.reduce(
      (suma, linea) => suma + (linea.lineDiscountMinor ?? 0),
      0
    );
    const taxMinor = lineas.reduce(
      (suma, linea) => suma + (linea.lineTaxMinor ?? 0),
      0
    );
    return {
      subtotalMinor,
      discountMinor,
      taxMinor,
      totalMinor: subtotalMinor - discountMinor + taxMinor,
      estimado: false,
      faltaPrecio: false,
      sinLineas,
    };
  }

  let subtotalMinor = 0;
  const discountMinor = 0;
  let taxMinor = 0;
  let faltaPrecio = false;
  for (const linea of lineas) {
    if (!precioValido(linea.unitPriceMinor)) {
      faltaPrecio = true;
      continue;
    }
    const base = linea.unitPriceMinor * linea.quantity;
    if (!Number.isSafeInteger(base)) {
      faltaPrecio = true;
      continue;
    }
    subtotalMinor += base;
    taxMinor += ivaDe(base, linea.taxRateBps);
  }
  return {
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor: subtotalMinor - discountMinor + taxMinor,
    estimado: true,
    faltaPrecio,
    sinLineas,
  };
}
