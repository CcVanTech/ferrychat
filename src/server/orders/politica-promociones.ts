/**
 * 117 — Adaptador interno entre los datos reales de pedidos/094 y el motor
 * puro `promos-politica.ts`.
 *
 * Primer tramo, sin wiring de producción ni migración: traduce líneas,
 * alcances y cupón 094 al contrato de 117, admite candidatos automáticos
 * explícitos ya acotados a la organización y coteja la cotización 094 con la
 * nueva para detectar discrepancias. No escribe canjes, no reserva cupos, no
 * expone costos y no cambia la respuesta pública de pedidos.
 *
 * Compatibilidad conservadora con 094:
 * - un fijo existente siempre se interpreta como `fixedScope: "global"`;
 * - los legados mantienen vigencia abierta (`nueva: false`, fechas `null`) y
 *   su límite anterior: solo cupo global (`maxUses`), sin límite por cliente;
 * - los ámbitos de artículo/familia y la unión sin duplicado salen de 094;
 * - el reparto, redondeo, IVA y huella se contrastan contra `cotizarPromo`.
 */

import {
  cotizarPromo,
  cubreLineaPromo,
  familiasCubiertas,
  ivaMitadArriba,
  type CotizacionPromo,
  type FamiliaParaPromo,
  type LineaParaPromo,
  type MotivoRechazoPromo,
  type PromoParaCotizar,
} from "@/lib/promos";
import {
  evaluarPoliticaPromociones,
  type AlcancePromocion,
  type EntradaPolitica,
  type LineaPolitica,
  type MotivoDescarte,
  type PromocionPolitica,
  type ResultadoPolitica,
} from "@/lib/promos-politica";

/** Línea de pedido tal como sale de `lineasDePedidoParaPromo`, con metadatos opcionales. */
export type LineaPedidoFuente = LineaParaPromo & {
  /** 078/094: el catálogo actual puede traer una categoría directa. */
  categoryId?: string | null;
  categoryIds?: readonly string[];
  /** Costo unitario conocido (0 es conocido; `null`/ausente es desconocido). */
  costMinor?: number | null;
  periodosFiscales?: unknown;
};

/** Candidato automático explícito que ya declara la organización a la que pertenece. */
export type PromocionAutomaticaFuente = PromocionPolitica & {
  organizationId: string;
};

export type OpcionesCupon094 = {
  /** Conteo de usos del cliente ya persistido cuando exista la etapa siguiente. */
  customerUses?: number;
  /**
   * Se omite para conservar el comportamiento legado: sin límite por cliente.
   * Un valor explícito (p. ej. 1) ya aplica la política nueva de códigos.
   */
  perCustomerLimit?: number | null;
  /** `true` exige fechas válidas de inicio y fin en la zona del negocio. */
  nueva?: boolean;
};

export type EntradaAdaptadorPolitica = {
  organizationId: string;
  lineas: readonly LineaPedidoFuente[];
  /** Cupón 094 elegido manualmente; opcional. Nunca se autoaplica. */
  cupon?: PromoParaCotizar | null;
  opcionesCupon?: OpcionesCupon094;
  /** Automáticas explícitas de la organización; no se buscan en BD aquí. */
  automaticas?: readonly PromocionAutomaticaFuente[];
  familias: readonly FamiliaParaPromo[];
  currency: string;
  ahora: Date;
  zonaNegocio: string;
};

export type DiscrepanciaCotejo = {
  campo: string;
  actual094: unknown;
  politica117: unknown;
};

export type CotejoCotizacion094 =
  | {
      coincide: true;
      estado: "valida";
      huella: string;
      subtotalMinor: number;
      discountMinor: number;
      taxMinor: number;
      totalMinor: number;
    }
  | {
      coincide: true;
      estado: "rechazada";
      motivo: MotivoRechazoPromo;
      motivoPolitica: MotivoDescarte;
    }
  | { coincide: false; discrepancias: DiscrepanciaCotejo[] };

const MOTIVO_RECHAZO_A_DESCARTE: Record<MotivoRechazoPromo, MotivoDescarte> = {
  no_existe: "sin_alcance",
  pausada: "pausada",
  aun_no: "aun_no",
  vencida: "vencida",
  agotado: "agotado",
  moneda_incompatible: "moneda_incompatible",
  sin_lineas: "sin_lineas",
  sin_lineas_elegibles: "sin_alcance",
  sin_beneficio: "sin_beneficio",
};

/** Línea de pedido/094 → línea del motor 117; `undefined`/`null` en costo queda desconocido. */
export function lineaPedidoAPolitica(linea: LineaPedidoFuente): LineaPolitica {
  const categorias = new Set<string>(linea.categoryIds ?? []);
  if (linea.categoryId) categorias.add(linea.categoryId);
  return {
    lineId: linea.lineId,
    inventoryItemId: linea.inventoryItemId,
    quantity: linea.quantity,
    unitPriceMinor: linea.unitPriceMinor,
    taxRateBps: linea.taxRateBps,
    familyId: linea.familyId ?? null,
    categoryIds: [...categorias].sort(),
    costMinor: linea.costMinor ?? null,
  };
}

/** Ámbito 094 (`appliesToAll`, artículos y nodos de familia) → alcance 117. */
export function alcance094APolitica(
  promo: Pick<PromoParaCotizar, "appliesToAll" | "itemIds" | "familyIds"> & {
    categoryIds?: readonly string[];
  },
): AlcancePromocion {
  return {
    todoCatalogo: promo.appliesToAll,
    itemIds: [...promo.itemIds],
    familyIds: [...promo.familyIds],
    ...(promo.categoryIds && promo.categoryIds.length > 0
      ? { categoryIds: [...promo.categoryIds] }
      : {}),
  };
}

/** Exclusiones 117 persistidas o ausentes en el legado 094. */
export function exclusiones094APolitica(
  promo: Pick<PromoParaCotizar, "exclusionItemIds" | "exclusionFamilyIds" | "exclusionCategoryIds">,
): PromocionPolitica["exclusiones"] {
  const itemIds = promo.exclusionItemIds ?? [];
  const familyIds = promo.exclusionFamilyIds ?? [];
  const categoryIds = promo.exclusionCategoryIds ?? [];
  if (itemIds.length === 0 && familyIds.length === 0 && categoryIds.length === 0) {
    return undefined;
  }
  return {
    ...(itemIds.length > 0 ? { itemIds: [...itemIds] } : {}),
    ...(familyIds.length > 0 ? { familyIds: [...familyIds] } : {}),
    ...(categoryIds.length > 0 ? { categoryIds: [...categoryIds] } : {}),
  };
}

/**
 * Cupón 094 → promoción manual de 117. Conserva el comportamiento legado por
 * defecto: fijo global, vigencia abierta permitida, solo cupo global y sin
 * límite por cliente. Las opciones permiten introducir después datos nuevos.
 */
export function cupon094APolitica(
  promo: PromoParaCotizar,
  opciones: OpcionesCupon094 = {},
): PromocionPolitica {
  const exclusiones = exclusiones094APolitica(promo);
  return {
    id: promo.id,
    code: promo.code,
    kind: promo.kind,
    percentBps: promo.percentBps,
    fixedValueMinor: promo.fixedValueMinor,
    fixedScope: promo.kind === "fixed" ? (promo.fixedScope ?? "global") : null,
    currency: promo.currency,
    alcance: alcance094APolitica(promo),
    ...(exclusiones ? { exclusiones } : {}),
    active: promo.active,
    nueva: opciones.nueva ?? false,
    validFrom: promo.validFrom,
    validTo: promo.validTo,
    timeZone: promo.timeZone,
    maxUses: promo.maxUses,
    uses: promo.uses,
    perCustomerLimit:
      opciones.perCustomerLimit !== undefined
        ? opciones.perCustomerLimit
        : (promo.perCustomerLimit ?? null),
    customerUses: opciones.customerUses ?? promo.customerUses ?? 0,
    minimoElegibleMinor: promo.minimumEligibleMinor ?? null,
  };
}

/**
 * Valida que cada automática explícita pertenezca a la organización del pedido
 * y la traduce al motor puro. Una candidata ajena es un error de programación
 * o de aislamiento: se rechaza antes de evaluar, no se ignora en silencio.
 */
export function automaticasExplicitasAPolitica(
  organizationId: string,
  candidatas: readonly PromocionAutomaticaFuente[],
): PromocionPolitica[] {
  if (!organizationId) throw new Error("Organización requerida para las promociones automáticas");
  return candidatas.map((candidata) => {
    if (candidata.organizationId !== organizationId) {
      throw new Error(
        `Promoción automática ${candidata.id} de otra organización; no se evalúa ningún candidato`,
      );
    }
    const { organizationId: _, ...promo } = candidata;
    return promo;
  });
}

/** Evalúa la política 117 sobre datos de pedido/094 sin consumir cupos ni escribir nada. */
export function evaluarPoliticaDePedido(fuente: EntradaAdaptadorPolitica): ResultadoPolitica {
  const automaticas = automaticasExplicitasAPolitica(
    fuente.organizationId,
    fuente.automaticas ?? [],
  );
  const codigoManual = fuente.cupon
    ? cupon094APolitica(fuente.cupon, fuente.opcionesCupon)
    : null;
  const entrada: EntradaPolitica = {
    lineas: fuente.lineas.map(lineaPedidoAPolitica),
    automaticas,
    ...(codigoManual ? { codigoManual } : {}),
    familias: fuente.familias,
    currency: fuente.currency,
    ahora: fuente.ahora,
    zonaNegocio: fuente.zonaNegocio,
  };
  return evaluarPoliticaPromociones(entrada);
}

function sumaMinor(valores: Iterable<number>): number | null {
  let total = 0n;
  for (const valor of valores) {
    if (!Number.isSafeInteger(valor) || valor < 0) return null;
    total += BigInt(valor);
  }
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(total);
}

/**
 * Misma huella canónica de 094 (`v: 1`), reconstruida desde el resultado 117
 * para cotejar tokens de vista previa. 094 la mantiene privada en `promos.ts`;
 * esta copia se contrasta en las pruebas contra `cotizarPromo` para detectar
 * cualquier deriva si cambia aquel contrato.
 */
function huellaPoliticaCompatible094(input: {
  promo: PromocionPolitica;
  resultado: Extract<ResultadoPolitica, { estado: "aplicada" }>;
  lineasFuente: readonly LineaPedidoFuente[];
  familias: readonly FamiliaParaPromo[];
  currency: string;
}): string {
  const { promo, resultado, lineasFuente, familias, currency } = input;
  const cubiertas = familiasCubiertas(familias, promo.alcance.familyIds ?? []);
  const porLinea = new Map(resultado.lineas.map((l) => [l.lineId, l]));
  const lineas = lineasFuente
    .map((fuente) => {
      const nueva = porLinea.get(fuente.lineId);
      if (!nueva) return null;
      const eligible = cubreLineaPromo(
        {
          appliesToAll: promo.alcance.todoCatalogo === true,
          itemIds: promo.alcance.itemIds ?? [],
        },
        fuente,
        cubiertas,
      );
      return {
        inventoryItemId: fuente.inventoryItemId,
        quantity: fuente.quantity,
        unitPriceMinor: fuente.unitPriceMinor,
        taxRateBps: fuente.taxRateBps,
        eligible,
        baseMinor: nueva.baseMinor,
        discountMinor: nueva.discountMinor,
        netBaseMinor: nueva.netBaseMinor,
        taxMinor: ivaMitadArriba(nueva.netBaseMinor, fuente.taxRateBps),
      };
    })
    .filter((l): l is NonNullable<typeof l> => l !== null)
    .sort((a, b) =>
      a.inventoryItemId < b.inventoryItemId ? -1 : a.inventoryItemId > b.inventoryItemId ? 1 : 0,
    );
  const subtotalMinor = sumaMinor(lineas.map((l) => l.baseMinor)) ?? 0;
  const discountMinor = resultado.ahorroTotalMinor;
  const taxMinor = sumaMinor(lineas.map((l) => l.taxMinor)) ?? 0;
  const totalMinor = subtotalMinor - discountMinor + taxMinor;
  return JSON.stringify({
    v: 1,
    promoId: promo.id,
    code: promo.code ?? "",
    kind: promo.kind,
    percentBps: promo.kind === "percent" ? (promo.percentBps ?? null) : null,
    fixedValueMinor: promo.kind === "fixed" ? (promo.fixedValueMinor ?? null) : null,
    currency,
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor,
    lines: lineas,
  });
}

/**
 * Coteja la cotización 094 actual (`cotizarPromo`) contra la nueva política
 * 117 con el cupón legado adaptado. No modifica datos ni consume cupos:
 * devuelve discrepancias explícitas si el motor nuevo difiere en rechazo,
 * líneas, importes, IVA, total final o huella.
 */
export function cotejarCotizacion094ConPolitica(input: {
  organizationId: string;
  lineas: readonly LineaPedidoFuente[];
  cupon: PromoParaCotizar;
  familias: readonly FamiliaParaPromo[];
  currency: string;
  ahora: Date;
  zonaNegocio: string;
}): CotejoCotizacion094 {
  const actual: CotizacionPromo = cotizarPromo({
    promo: input.cupon,
    lineas: input.lineas,
    currency: input.currency,
    ahora: input.ahora,
    familias: input.familias,
  });
  const politica = evaluarPoliticaDePedido({
    organizationId: input.organizationId,
    lineas: input.lineas,
    cupon: input.cupon,
    familias: input.familias,
    currency: input.currency,
    ahora: input.ahora,
    zonaNegocio: input.zonaNegocio,
  });

  if (!actual.ok) {
    const motivoEsperado = MOTIVO_RECHAZO_A_DESCARTE[actual.motivo];
    const discrepancias: DiscrepanciaCotejo[] = [];
    if (politica.estado !== "aplicada") {
      discrepancias.push({
        campo: "estado",
        actual094: "rechazada",
        politica117: politica.estado,
      });
    } else {
      if (politica.ahorroTotalMinor !== 0) {
        discrepancias.push({
          campo: "ahorroTotalMinor",
          actual094: 0,
          politica117: politica.ahorroTotalMinor,
        });
      }
      if (politica.codigoAplicado !== null) {
        discrepancias.push({
          campo: "codigoAplicado",
          actual094: null,
          politica117: politica.codigoAplicado,
        });
      }
      const descarte = politica.descartes.find((d) => d.promoId === input.cupon.id);
      if (!descarte) {
        discrepancias.push({
          campo: "descarte",
          actual094: actual.motivo,
          politica117: null,
        });
      } else if (descarte.motivo !== motivoEsperado) {
        discrepancias.push({
          campo: "motivo",
          actual094: actual.motivo,
          politica117: descarte.motivo,
        });
      }
    }
    if (discrepancias.length > 0) return { coincide: false, discrepancias };
    return {
      coincide: true,
      estado: "rechazada",
      motivo: actual.motivo,
      motivoPolitica: motivoEsperado,
    };
  }

  if (politica.estado !== "aplicada") {
    return {
      coincide: false,
      discrepancias: [{ campo: "estado", actual094: "valida", politica117: politica.estado }],
    };
  }

  const discrepancias: DiscrepanciaCotejo[] = [];
  if (politica.codigoAplicado !== actual.code) {
    discrepancias.push({
      campo: "codigoAplicado",
      actual094: actual.code,
      politica117: politica.codigoAplicado,
    });
  }
  if (politica.lineas.length !== actual.lines.length) {
    discrepancias.push({
      campo: "lineas.cantidad",
      actual094: actual.lines.length,
      politica117: politica.lineas.length,
    });
  }
  const nuevasPorLinea = new Map(politica.lineas.map((l) => [l.lineId, l]));
  const fuentesPorLinea = new Map(input.lineas.map((l) => [l.lineId, l]));
  for (const lineaActual of actual.lines) {
    const nueva = nuevasPorLinea.get(lineaActual.lineId);
    if (!nueva) {
      discrepancias.push({
        campo: `lineas.${lineaActual.lineId}`,
        actual094: "presente",
        politica117: "ausente",
      });
      continue;
    }
    if (nueva.baseMinor !== lineaActual.baseMinor) {
      discrepancias.push({
        campo: `lineas.${lineaActual.lineId}.baseMinor`,
        actual094: lineaActual.baseMinor,
        politica117: nueva.baseMinor,
      });
    }
    if (nueva.discountMinor !== lineaActual.discountMinor) {
      discrepancias.push({
        campo: `lineas.${lineaActual.lineId}.discountMinor`,
        actual094: lineaActual.discountMinor,
        politica117: nueva.discountMinor,
      });
    }
    if (nueva.netBaseMinor !== lineaActual.netBaseMinor) {
      discrepancias.push({
        campo: `lineas.${lineaActual.lineId}.netBaseMinor`,
        actual094: lineaActual.netBaseMinor,
        politica117: nueva.netBaseMinor,
      });
    }
    const ivaNuevo = ivaMitadArriba(nueva.netBaseMinor, lineaActual.taxRateBps);
    if (ivaNuevo !== lineaActual.taxMinor) {
      discrepancias.push({
        campo: `lineas.${lineaActual.lineId}.taxMinor`,
        actual094: lineaActual.taxMinor,
        politica117: ivaNuevo,
      });
    }
  }

  const subtotalNuevo = sumaMinor(politica.lineas.map((l) => l.baseMinor));
  const ivaNuevo = sumaMinor(
    politica.lineas.map((l) =>
      ivaMitadArriba(l.netBaseMinor, fuentesPorLinea.get(l.lineId)?.taxRateBps ?? null),
    ),
  );
  if (subtotalNuevo === null) {
    discrepancias.push({ campo: "subtotalMinor", actual094: actual.subtotalMinor, politica117: "fuera de rango" });
  } else if (subtotalNuevo !== actual.subtotalMinor) {
    discrepancias.push({
      campo: "subtotalMinor",
      actual094: actual.subtotalMinor,
      politica117: subtotalNuevo,
    });
  }
  if (politica.ahorroTotalMinor !== actual.discountMinor) {
    discrepancias.push({
      campo: "discountMinor",
      actual094: actual.discountMinor,
      politica117: politica.ahorroTotalMinor,
    });
  }
  if (ivaNuevo === null) {
    discrepancias.push({ campo: "taxMinor", actual094: actual.taxMinor, politica117: "fuera de rango" });
  } else if (ivaNuevo !== actual.taxMinor) {
    discrepancias.push({ campo: "taxMinor", actual094: actual.taxMinor, politica117: ivaNuevo });
  }
  if (subtotalNuevo !== null && ivaNuevo !== null) {
    const totalNuevo = subtotalNuevo - politica.ahorroTotalMinor + ivaNuevo;
    if (totalNuevo !== actual.totalMinor) {
      discrepancias.push({
        campo: "totalMinor",
        actual094: actual.totalMinor,
        politica117: totalNuevo,
      });
    }
  }

  if (discrepancias.length > 0) return { coincide: false, discrepancias };

  const promoPolitica = cupon094APolitica(input.cupon);
  const huellaNueva = huellaPoliticaCompatible094({
    promo: promoPolitica,
    resultado: politica,
    lineasFuente: input.lineas,
    familias: input.familias,
    currency: input.currency,
  });
  if (huellaNueva !== actual.huella) {
    return {
      coincide: false,
      discrepancias: [{ campo: "huella", actual094: actual.huella, politica117: huellaNueva }],
    };
  }

  return {
    coincide: true,
    estado: "valida",
    huella: actual.huella,
    subtotalMinor: actual.subtotalMinor,
    discountMinor: actual.discountMinor,
    taxMinor: actual.taxMinor,
    totalMinor: actual.totalMinor,
  };
}
