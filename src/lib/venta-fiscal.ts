/**
 * Integración fiscal 3.1 — adaptador PURO entre las líneas de venta que ya
 * existen (`LineaDePedido` / `customerOrderLine`) y el motor
 * `src/lib/impuestos.ts`.
 *
 * - No duplica el motor ni las promociones: llama a `calcularFiscal` y recibe
 *   descuentos ya repartidos (`lineDiscountMinor` del snapshot o los de una
 *   cotización de `promos.ts`). Aquí no se calcula ningún impuesto ni reparto.
 * - El tratamiento sale SIEMPRE de una `claveFiscal` explícita y de periodos
 *   explícitos. El `taxRateBps` histórico (incluido `null`) no clasifica: `null`
 *   no es `exento` ni `0`. Tampoco hay moneda, zona, fecha ni tarifa por
 *   defecto.
 * - Módulo puro: sin React, BD, red, variables de entorno ni configuración.
 *   Los consumidores pueden estimar o cotejar; el adaptador no escribe pedidos.
 */

import {
  ErrorFiscal,
  calcularFiscal,
  fotografiaCuadra,
  requiereRevision,
  type FotografiaFiscal,
  type LineaFiscal,
  type PeriodoFiscal,
} from "@/lib/impuestos";
import type { LineaCotizadaPromo } from "@/lib/promos";

/** Línea de venta tal como la tienen los pedidos, con su clave fiscal explícita. */
export type LineaVentaFiscal = {
  readonly lineId: string;
  readonly inventoryItemId: string;
  readonly quantity: number;
  /** Precio unitario sin impuesto; `null` = sin precio (se rechaza, no vale 0). */
  readonly unitPriceMinor: number | null;
  /**
   * Descuento ya repartido a la línea (antes de IVA). En borrador el snapshot
   * guarda 0; en confirmado es el `lineDiscountMinor` inmutable. Omitir/null
   * equivale a 0, como en `LineaDePedido`.
   */
  readonly lineDiscountMinor?: number | null;
  /** Tasa histórica de 080/094. Solo se conserva por compatibilidad; NO decide tratamiento. */
  readonly taxRateBps?: number | null;
  /** Clave fiscal explícita; `null` = artículo sin clasificar (se rechaza). */
  readonly claveFiscal: string | null;
};

/** Descuento que ya repartió `cotizarPromo` (094); aquí solo se transcribe. */
export type DescuentoProrrateadoVenta = Pick<
  LineaCotizadaPromo,
  "lineId" | "inventoryItemId" | "discountMinor"
>;

export type EntradaVentaFiscal = {
  readonly lineas: readonly LineaVentaFiscal[];
  /**
   * Alternativa al snapshot de la línea: los descuentos ya repartidos de una
   * cotización vigente. Si se entrega, debe cubrir todas las líneas y no puede
   * mezclarse con un `lineDiscountMinor` distinto de 0 en la misma línea.
   */
  readonly descuentos?: readonly DescuentoProrrateadoVenta[];
  readonly periodos: readonly PeriodoFiscal[];
  readonly currency: string;
  readonly zona: string;
  readonly ahora: Date;
};

const lineaInvalida = (detalle: string): never => {
  throw new ErrorFiscal("linea_invalida", detalle);
};

/**
 * Adapta las líneas de venta y sus descuentos ya prorrateados a la entrada del
 * motor fiscal. No completa clasificaciones, precios, descuentos ni impuestos:
 * el motor valida la forma y la aritmética.
 */
export function adaptarLineasVentaFiscal(input: {
  lineas: readonly LineaVentaFiscal[];
  descuentos?: readonly DescuentoProrrateadoVenta[];
}): LineaFiscal[] {
  if (!input || !Array.isArray(input.lineas)) {
    throw new ErrorFiscal("linea_invalida", "Faltan las líneas de venta");
  }
  const { lineas, descuentos } = input;

  let prorrateados: Map<string, DescuentoProrrateadoVenta> | null = null;
  if (descuentos !== undefined) {
    if (!Array.isArray(descuentos)) lineaInvalida("Descuentos prorrateados inválidos");
    prorrateados = new Map();
    for (const descuento of descuentos) {
      if (
        !descuento ||
        typeof descuento.lineId !== "string" ||
        descuento.lineId === "" ||
        typeof descuento.inventoryItemId !== "string" ||
        descuento.inventoryItemId === ""
      ) {
        lineaInvalida("Descuento prorrateado sin identidad");
      }
      if (prorrateados.has(descuento.lineId)) {
        lineaInvalida(`Descuento prorrateado repetido: ${descuento.lineId}`);
      }
      prorrateados.set(descuento.lineId, descuento);
    }
  }

  const usados = new Set<string>();
  const adaptadas = lineas.map((linea): LineaFiscal => {
    if (!linea || typeof linea !== "object") lineaInvalida("Línea de venta ausente");
    if (linea.unitPriceMinor === null || linea.unitPriceMinor === undefined) {
      lineaInvalida(`Línea sin precio: ${linea.lineId}`);
    }

    let discountMinor = linea.lineDiscountMinor ?? 0;
    if (prorrateados) {
      const descuento = prorrateados.get(linea.lineId);
      if (!descuento) {
        return lineaInvalida(`Falta el descuento prorrateado de la línea: ${linea.lineId}`);
      }
      if (descuento.inventoryItemId !== linea.inventoryItemId) {
        lineaInvalida(`Descuento prorrateado de otro artículo en la línea: ${linea.lineId}`);
      }
      if (discountMinor !== 0) {
        lineaInvalida(`Descuento de snapshot y prorrateado a la vez: ${linea.lineId}`);
      }
      usados.add(linea.lineId);
      discountMinor = descuento.discountMinor;
    }

    return {
      lineId: linea.lineId,
      inventoryItemId: linea.inventoryItemId,
      claveFiscal: linea.claveFiscal ?? null,
      quantity: linea.quantity,
      unitPriceMinor: linea.unitPriceMinor,
      discountMinor,
    };
  });

  if (prorrateados) {
    for (const lineId of prorrateados.keys()) {
      if (!usados.has(lineId)) lineaInvalida(`Descuento prorrateado sin línea: ${lineId}`);
    }
  }
  return adaptadas;
}

/** Previsualiza la fotografía fiscal de la venta con el motor, sin persistirla. */
export function previsualizarVentaFiscal(input: EntradaVentaFiscal): FotografiaFiscal {
  if (!input || typeof input !== "object") {
    throw new ErrorFiscal("linea_invalida", "Entrada fiscal ausente");
  }
  const lineas = adaptarLineasVentaFiscal({
    lineas: input.lineas,
    descuentos: input.descuentos,
  });
  return calcularFiscal({
    lineas,
    periodos: input.periodos,
    currency: input.currency,
    zona: input.zona,
    ahora: input.ahora,
  });
}

/** Línea de un snapshot confirmado (mismos campos que `customerOrderLine`). */
export type LineaVentaRegistrada = {
  readonly lineId: string;
  readonly inventoryItemId: string;
  readonly quantity: number;
  readonly unitPriceMinor: number;
  readonly lineSubtotalMinor: number;
  readonly lineDiscountMinor: number;
  readonly lineTaxMinor: number;
};

/** Importes ya guardados de un pedido (cabecera + opcionalmente sus líneas). */
export type ImportesVentaRegistrados = {
  readonly currency?: string;
  readonly subtotalMinor: number;
  /** Ausente en snapshots anteriores a 094 = 0, como en `SnapshotDePedido`. */
  readonly discountMinor?: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
  readonly lineas?: readonly LineaVentaRegistrada[];
};

export type DiferenciaFiscal =
  | {
      readonly ambito: "pedido";
      readonly campo: "moneda";
      readonly calculado: string;
      readonly registrado: string;
    }
  | {
      readonly ambito: "pedido";
      readonly campo: "subtotal" | "descuento" | "impuesto" | "total";
      readonly calculado: number;
      readonly registrado: number;
    }
  | {
      readonly ambito: "linea";
      readonly lineId: string;
      readonly campo: "faltante" | "sobrante";
      readonly calculado: string | null;
      readonly registrado: string | null;
    }
  | {
      readonly ambito: "linea";
      readonly lineId: string;
      readonly campo: "duplicada";
      readonly calculado: number;
      readonly registrado: number;
    }
  | {
      readonly ambito: "linea";
      readonly lineId: string;
      readonly campo: "inventario";
      readonly calculado: string;
      readonly registrado: string;
    }
  | {
      readonly ambito: "linea";
      readonly lineId: string;
      readonly campo: "cantidad" | "precio" | "base" | "descuento" | "impuesto";
      readonly calculado: number;
      readonly registrado: number;
    };

export type CotejoFiscal = {
  /** `false` si la fotografía no cuadra consigo misma; entonces nunca hay coincidencia. */
  readonly fotografiaValida: boolean;
  readonly coincide: boolean;
  readonly diferencias: readonly DiferenciaFiscal[];
};

/**
 * Coteja una fotografía fiscal con importes ya registrados (pedido confirmado
 * o snapshot existente). No recalcula impuestos ni consulta tarifas: compara la
 * fotografía tal como está contra lo guardado. Una fotografía alterada o
 * corrupta nunca da coincidencia.
 */
export function cotejarVentaFiscal(
  foto: unknown,
  registrado: ImportesVentaRegistrados,
): CotejoFiscal {
  if (!fotografiaCuadra(foto)) {
    return { fotografiaValida: false, coincide: false, diferencias: [] };
  }
  const valida = foto as FotografiaFiscal;
  const diferencias: DiferenciaFiscal[] = [];
  const pedido = (campo: "subtotal" | "descuento" | "impuesto" | "total", calculado: number, valor: number) => {
    if (calculado !== valor) {
      diferencias.push({ ambito: "pedido", campo, calculado, registrado: valor });
    }
  };

  if (registrado.currency !== undefined && valida.currency !== registrado.currency) {
    diferencias.push({
      ambito: "pedido",
      campo: "moneda",
      calculado: valida.currency,
      registrado: registrado.currency,
    });
  }
  pedido("subtotal", valida.subtotalMinor, registrado.subtotalMinor);
  pedido("descuento", valida.discountMinor, registrado.discountMinor ?? 0);
  pedido("impuesto", valida.taxMinor, registrado.taxMinor);
  pedido("total", valida.totalMinor, registrado.totalMinor);

  if (registrado.lineas !== undefined) {
    const fotoPorLinea = new Map(valida.lineas.map((l) => [l.lineId, l]));
    const registradas = new Map<string, LineaVentaRegistrada>();
    const repeticiones = new Map<string, number>();
    for (const linea of registrado.lineas) {
      if (!linea || typeof linea.lineId !== "string" || linea.lineId === "") {
        lineaInvalida("Línea registrada sin identidad");
      }
      repeticiones.set(linea.lineId, (repeticiones.get(linea.lineId) ?? 0) + 1);
      if (!registradas.has(linea.lineId)) registradas.set(linea.lineId, linea);
    }

    const ids = [...new Set([...fotoPorLinea.keys(), ...registradas.keys()])].sort();
    for (const lineId of ids) {
      const fotografiada = fotoPorLinea.get(lineId);
      const linea = registradas.get(lineId);
      const veces = repeticiones.get(lineId);
      if (veces !== undefined && veces > 1) {
        diferencias.push({ ambito: "linea", lineId, campo: "duplicada", calculado: 1, registrado: veces });
      }
      if (fotografiada && !linea) {
        diferencias.push({
          ambito: "linea",
          lineId,
          campo: "faltante",
          calculado: fotografiada.inventoryItemId,
          registrado: null,
        });
        continue;
      }
      if (!fotografiada && linea) {
        diferencias.push({
          ambito: "linea",
          lineId,
          campo: "sobrante",
          calculado: null,
          registrado: linea.inventoryItemId,
        });
        continue;
      }
      if (!fotografiada || !linea) continue;

      if (fotografiada.inventoryItemId !== linea.inventoryItemId) {
        diferencias.push({
          ambito: "linea",
          lineId,
          campo: "inventario",
          calculado: fotografiada.inventoryItemId,
          registrado: linea.inventoryItemId,
        });
      }
      const comparar = (
        campo: "cantidad" | "precio" | "base" | "descuento" | "impuesto",
        calculado: number,
        valor: number,
      ) => {
        if (calculado !== valor) {
          diferencias.push({ ambito: "linea", lineId, campo, calculado, registrado: valor });
        }
      };
      comparar("cantidad", fotografiada.quantity, linea.quantity);
      comparar("precio", fotografiada.unitPriceMinor, linea.unitPriceMinor);
      comparar("base", fotografiada.baseMinor, linea.lineSubtotalMinor);
      comparar("descuento", fotografiada.discountMinor, linea.lineDiscountMinor);
      comparar("impuesto", fotografiada.taxMinor, linea.lineTaxMinor);
    }
  }

  return { fotografiaValida: true, coincide: diferencias.length === 0, diferencias };
}

export type EstadoRevisionBorrador = "vigente" | "requiere_revision" | "sin_fotografia";

export type RevisionBorradorFiscal = {
  readonly estado: EstadoRevisionBorrador;
  readonly actual: FotografiaFiscal;
  /** Solo la fotografía revisada válida; `null` si faltaba o no cuadraba. */
  readonly revisada: FotografiaFiscal | null;
};

/**
 * ¿El borrador revisado sigue vigente frente al cálculo actual? Reutiliza
 * `requiereRevision` del motor. Sin fotografía revisada no se inventa una
 * revisión ni se rellenan históricos: el estado es `sin_fotografia`.
 */
export function revisarBorradorVentaFiscal(
  input: EntradaVentaFiscal & { readonly revisada?: unknown },
): RevisionBorradorFiscal {
  if (!input || typeof input !== "object") {
    throw new ErrorFiscal("linea_invalida", "Entrada fiscal ausente");
  }
  const actual = previsualizarVentaFiscal(input);
  if (input.revisada === undefined || input.revisada === null) {
    return { estado: "sin_fotografia", actual, revisada: null };
  }
  if (!fotografiaCuadra(input.revisada)) {
    return { estado: "requiere_revision", actual, revisada: null };
  }
  const revisada = input.revisada as FotografiaFiscal;
  return {
    estado: requiereRevision(revisada, actual) ? "requiere_revision" : "vigente",
    actual,
    revisada,
  };
}
