/**
 * 117 — Política pura de promociones (C06 / C06b).
 *
 * Motor determinista, sin base de datos ni efectos: no reserva ni consume
 * cupos, no escribe canjes y no implementa autorizaciones. Recibe líneas,
 * promociones automáticas, opcionalmente UN código manual, el árbol de
 * familias, moneda, zona del negocio e instante. Devuelve ganadores por línea,
 * ahorro, descartes con motivo y una señal interna de costo (sin exponer el
 * costo).
 *
 * Reutiliza `familiasCubiertas` y `repartirDescuento` de 094, y la vigencia en
 * zona local de `promos-fechas`. Si una combinación no tiene regla definida
 * (p. ej. dos fijos globales solapados o un fijo sin alcance), devuelve
 * `requiere_revision` y ningún ganador parcial.
 */

import {
  familiasCubiertas,
  repartirDescuento,
  type FamiliaParaPromo,
  type LineaParaPromo,
  type TipoPromo,
} from "@/lib/promos";
import { estadoDeVentana, sumarDia, zonaEfectiva } from "@/lib/promos-fechas";

export type OrigenPromocion = "automatica" | "codigo";
export type AlcanceMontoFijo = "global" | "linea";

export type AlcancePromocion = {
  todoCatalogo?: boolean;
  itemIds?: readonly string[];
  familyIds?: readonly string[];
  categoryIds?: readonly string[];
};

export type ExclusionesPromocion = {
  itemIds?: readonly string[];
  familyIds?: readonly string[];
  categoryIds?: readonly string[];
};

export type PromocionPolitica = {
  id: string;
  /** Texto del código solo para promociones manuales. */
  code?: string | null;
  kind: TipoPromo;
  percentBps?: number | null;
  fixedValueMinor?: number | null;
  /** Obligatorio en `fixed`: `global` = un monto para toda la promoción; `linea` = por línea. */
  fixedScope?: AlcanceMontoFijo | null;
  currency?: string | null;
  alcance: AlcancePromocion;
  exclusiones?: ExclusionesPromocion;
  active: boolean;
  /** Nueva promoción: fechas de inicio y fin obligatorias en zona del negocio. */
  nueva?: boolean;
  validFrom?: string | null;
  validTo?: string | null;
  /** Zona histórica de la promoción; las nuevas usan la zona del negocio. */
  timeZone?: string | null;
  maxUses?: number | null;
  uses?: number;
  /**
   * Uso por cliente. Omitido: 1 en códigos (aprobado) y sin límite en
   * automáticas (repetibles salvo límite). `null` explícito = sin límite.
   */
  perCustomerLimit?: number | null;
  customerUses?: number;
  /** Base elegible mínima antes de descontar. */
  minimoElegibleMinor?: number | null;
};

export type LineaPolitica = {
  lineId: string;
  inventoryItemId: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number | null;
  familyId?: string | null;
  categoryIds?: readonly string[];
  /** Costo unitario conocido en unidades menores; `null`/ausente = desconocido. */
  costMinor?: number | null;
};

export type EntradaPolitica = {
  lineas: readonly LineaPolitica[];
  automaticas: readonly PromocionPolitica[];
  codigoManual?: PromocionPolitica | null;
  familias: readonly FamiliaParaPromo[];
  currency: string;
  ahora: Date;
  zonaNegocio: string;
};

export type MotivoDescarte =
  | "pausada"
  | "aun_no"
  | "vencida"
  | "vigencia_incompleta"
  | "valor_invalido"
  | "moneda_incompatible"
  | "agotado"
  | "limite_cliente"
  | "sin_lineas"
  | "sin_alcance"
  | "minimo_no_alcanzado"
  | "sin_beneficio"
  | "no_mejora"
  | "empate_automatica"
  | "superada_por_otra"
  | "superada_por_global";

export const MENSAJE_DESCARTE_POLITICA: Record<MotivoDescarte, string> = {
  pausada: "La promoción está pausada.",
  aun_no: "La promoción todavía no está vigente.",
  vencida: "La promoción ya venció.",
  vigencia_incompleta: "Una promoción nueva exige inicio y fin válidos, con el fin igual o posterior al inicio.",
  valor_invalido: "La promoción tiene un valor fuera de los límites permitidos.",
  moneda_incompatible: "El monto fijo es de otra moneda y no se convierte.",
  agotado: "La promoción ya alcanzó su cupo.",
  limite_cliente: "El cliente ya alcanzó su límite de usos para esta promoción.",
  sin_lineas: "El pedido no tiene líneas.",
  sin_alcance: "La promoción no cubre ningún artículo del pedido.",
  minimo_no_alcanzado: "La base elegible no alcanza el mínimo de la promoción.",
  sin_beneficio: "La promoción no genera un descuento mayor que cero en este pedido.",
  no_mejora: "El código no mejora la promoción actual.",
  empate_automatica: "En empate se conserva la promoción automática y el código no se consume.",
  superada_por_otra: "Otra promoción ofrece un mejor beneficio o mejor desempate.",
  superada_por_global: "Un descuento fijo global sobre el pedido supera esta oferta.",
};

export type MotivoRevision = {
  codigo: "ids_duplicados" | "fijo_sin_alcance" | "globales_solapados";
  mensaje: string;
  promoIds?: string[];
};

export type DescartePromocion = {
  promoId: string;
  origen: OrigenPromocion;
  codigo: string | null;
  motivo: MotivoDescarte;
  mensaje: string;
  /** Ahorro que ya dan los ganadores en las líneas cubiertas (solo informativo). */
  ahorroActualMinor?: number;
};

export type GanadorPromocion = {
  promoId: string;
  origen: OrigenPromocion;
  codigo: string | null;
  kind: TipoPromo;
  percentBps: number | null;
  fixedValueMinor: number | null;
  fixedScope: AlcanceMontoFijo | null;
};

export type LineaResuelta = {
  lineId: string;
  inventoryItemId: string;
  baseMinor: number;
  discountMinor: number;
  netBaseMinor: number;
  ganador: GanadorPromocion | null;
};

export type SenalCosto = {
  requiereAutorizacion: boolean;
  lineasBajoCosto: string[];
};

export type ResultadoPolitica =
  | {
      estado: "aplicada";
      requiereRevision: false;
      lineas: LineaResuelta[];
      ahorroTotalMinor: number;
      codigoAplicado: string | null;
      descartes: DescartePromocion[];
      senalCosto: SenalCosto;
    }
  | {
      estado: "requiere_revision";
      requiereRevision: true;
      motivos: MotivoRevision[];
    };

type RangoEspecificidad = { nivel: number; distancia: number };

type LineaValidada = {
  lineId: string;
  inventoryItemId: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number | null;
  familyId: string | null;
  categoryIds: readonly string[];
  costMinor: number | null;
  baseMinor: number;
};

type Contexto = {
  lineas: LineaValidada[];
  lineasParaPromo: LineaParaPromo[];
  bases: number[];
  familias: readonly FamiliaParaPromo[];
  currency: string;
  ahora: Date;
  zonaNegocio: string;
};

type EvaluacionValida = {
  tipo: "valida";
  promo: PromocionPolitica;
  origen: OrigenPromocion;
  codigo: string | null;
  cobertura: string[];
  descuentos: Map<string, number>;
  especificidades: Map<string, RangoEspecificidad>;
  mejorEspecificidad: RangoEspecificidad;
  total: number;
  esGlobal: boolean;
};

type EvaluacionDescarte = {
  tipo: "descarte";
  promoId: string;
  origen: OrigenPromocion;
  codigo: string | null;
  motivo: MotivoDescarte;
  mensaje: string;
  ahorroActualMinor?: number;
};

type EvaluacionRevision = { tipo: "revision"; motivo: MotivoRevision };
type Evaluacion = EvaluacionValida | EvaluacionDescarte | EvaluacionRevision;

function numeroSeguro(n: bigint, contexto: string): number {
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`${contexto}: importe fuera del rango seguro`);
  }
  return Number(n);
}

function esEnteroNoNegativo(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 0;
}

function compararEspecificidad(a: RangoEspecificidad, b: RangoEspecificidad): number {
  return a.nivel - b.nivel || a.distancia - b.distancia;
}

function codigoDe(promo: PromocionPolitica, origen: OrigenPromocion): string | null {
  if (origen !== "codigo") return null;
  return promo.code ?? null;
}

function descartar(
  promo: PromocionPolitica,
  origen: OrigenPromocion,
  motivo: MotivoDescarte,
  ahorroActualMinor?: number,
): EvaluacionDescarte {
  return {
    tipo: "descarte",
    promoId: promo.id,
    origen,
    codigo: codigoDe(promo, origen),
    motivo,
    mensaje: MENSAJE_DESCARTE_POLITICA[motivo],
    ...(ahorroActualMinor !== undefined ? { ahorroActualMinor } : {}),
  };
}

function validarLineas(lineas: readonly LineaPolitica[]): LineaValidada[] {
  const vistas = new Set<string>();
  const validadas: LineaValidada[] = [];
  lineas.forEach((linea, indice) => {
    if (!linea.lineId || !linea.inventoryItemId) throw new Error(`Línea ${indice} sin identidad`);
    if (vistas.has(linea.lineId)) throw new Error(`Línea duplicada: ${linea.lineId}`);
    vistas.add(linea.lineId);
    if (!Number.isSafeInteger(linea.quantity) || linea.quantity <= 0) {
      throw new Error(`Cantidad inválida en línea ${indice}`);
    }
    if (!Number.isSafeInteger(linea.unitPriceMinor) || linea.unitPriceMinor < 0) {
      throw new Error(`Precio inválido en línea ${indice}`);
    }
    if (
      linea.taxRateBps !== null &&
      (!Number.isInteger(linea.taxRateBps) || linea.taxRateBps < 0 || linea.taxRateBps > 10_000)
    ) {
      throw new Error(`Tasa de IVA inválida en línea ${indice}`);
    }
    const costMinor = linea.costMinor ?? null;
    if (costMinor !== null && !esEnteroNoNegativo(costMinor)) {
      throw new Error(`Costo inválido en línea ${indice}`);
    }
    const categoryIds = linea.categoryIds ?? [];
    if (!categoryIds.every((c) => typeof c === "string" && c.length > 0)) {
      throw new Error(`Categoría inválida en línea ${indice}`);
    }
    const baseMinor = numeroSeguro(
      BigInt(linea.unitPriceMinor) * BigInt(linea.quantity),
      "Base de línea",
    );
    validadas.push({
      lineId: linea.lineId,
      inventoryItemId: linea.inventoryItemId,
      quantity: linea.quantity,
      unitPriceMinor: linea.unitPriceMinor,
      taxRateBps: linea.taxRateBps,
      familyId: linea.familyId ?? null,
      categoryIds,
      costMinor,
      baseMinor,
    });
  });
  return validadas;
}

function distanciaFamiliaSeleccionada(
  familyId: string,
  seleccionadas: ReadonlySet<string>,
  padres: ReadonlyMap<string, string | null>,
): number | null {
  let actual: string | null = familyId;
  let distancia = 0;
  const vistos = new Set<string>();
  while (actual !== null) {
    if (seleccionadas.has(actual)) return distancia;
    if (vistos.has(actual)) return null;
    vistos.add(actual);
    actual = padres.get(actual) ?? null;
    distancia += 1;
  }
  return null;
}

function especificidadDeLinea(
  promo: PromocionPolitica,
  linea: LineaValidada,
  familiasIncluidas: ReadonlySet<string>,
  seleccionadas: ReadonlySet<string>,
  padres: ReadonlyMap<string, string | null>,
): RangoEspecificidad {
  const items = new Set(promo.alcance.itemIds ?? []);
  if (items.has(linea.inventoryItemId)) return { nivel: 0, distancia: 0 };
  if (linea.familyId !== null && familiasIncluidas.has(linea.familyId) && seleccionadas.size > 0) {
    const distancia = distanciaFamiliaSeleccionada(linea.familyId, seleccionadas, padres);
    if (distancia !== null) return { nivel: 1, distancia };
  }
  const categorias = new Set(promo.alcance.categoryIds ?? []);
  if (linea.categoryIds.some((c) => categorias.has(c))) return { nivel: 2, distancia: 0 };
  if (promo.alcance.todoCatalogo === true) return { nivel: 3, distancia: 0 };
  return { nivel: 4, distancia: 0 };
}

function evaluarCandidato(
  promo: PromocionPolitica,
  origen: OrigenPromocion,
  ctx: Contexto,
  padres: ReadonlyMap<string, string | null>,
): Evaluacion {
  if (!promo.active) return descartar(promo, origen, "pausada");

  if (promo.nueva === true) {
    if (
      !promo.validFrom ||
      !promo.validTo ||
      sumarDia(promo.validFrom) === null ||
      sumarDia(promo.validTo) === null ||
      promo.validFrom > promo.validTo
    ) {
      return descartar(promo, origen, "vigencia_incompleta");
    }
  }

  const zona = promo.nueva === true
    ? zonaEfectiva(ctx.zonaNegocio)
    : zonaEfectiva(promo.timeZone ?? ctx.zonaNegocio);
  const estado = estadoDeVentana(
    { validFrom: promo.validFrom ?? null, validTo: promo.validTo ?? null, timeZone: zona },
    ctx.ahora,
  );
  if (estado === "aun_no") return descartar(promo, origen, "aun_no");
  if (estado === "vencida") return descartar(promo, origen, "vencida");

  let percentBps: number | null = null;
  let fixedValueMinor: number | null = null;
  let fixedScope: AlcanceMontoFijo | null = null;

  if (promo.kind === "percent") {
    const pct = promo.percentBps;
    if (
      pct === null ||
      pct === undefined ||
      !Number.isSafeInteger(pct) ||
      pct < 1 ||
      pct > 10_000
    ) {
      return descartar(promo, origen, "valor_invalido");
    }
    percentBps = pct;
  } else if (promo.kind === "fixed") {
    const fijo = promo.fixedValueMinor;
    if (
      fijo === null ||
      fijo === undefined ||
      !Number.isSafeInteger(fijo) ||
      fijo <= 0
    ) {
      return descartar(promo, origen, "valor_invalido");
    }
    fixedValueMinor = fijo;
    if (!promo.currency || promo.currency !== ctx.currency) {
      return descartar(promo, origen, "moneda_incompatible");
    }
    if (promo.fixedScope !== "global" && promo.fixedScope !== "linea") {
      return {
        tipo: "revision",
        motivo: {
          codigo: "fijo_sin_alcance",
          mensaje: "Un monto fijo debe declarar si es global o por línea.",
          promoIds: [promo.id],
        },
      };
    }
    fixedScope = promo.fixedScope;
  } else {
    return descartar(promo, origen, "valor_invalido");
  }

  const uses = promo.uses ?? 0;
  if (!esEnteroNoNegativo(uses)) return descartar(promo, origen, "valor_invalido");
  if (promo.maxUses !== undefined && promo.maxUses !== null) {
    if (!esEnteroNoNegativo(promo.maxUses)) return descartar(promo, origen, "valor_invalido");
    if (uses >= promo.maxUses) return descartar(promo, origen, "agotado");
  }

  let limiteCliente: number | null;
  if (promo.perCustomerLimit === undefined) {
    limiteCliente = origen === "codigo" ? 1 : null;
  } else if (promo.perCustomerLimit === null) {
    limiteCliente = null;
  } else {
    if (!esEnteroNoNegativo(promo.perCustomerLimit)) {
      return descartar(promo, origen, "valor_invalido");
    }
    limiteCliente = promo.perCustomerLimit;
  }
  const customerUses = promo.customerUses ?? 0;
  if (!esEnteroNoNegativo(customerUses)) return descartar(promo, origen, "valor_invalido");
  if (limiteCliente !== null && customerUses >= limiteCliente) {
    return descartar(promo, origen, "limite_cliente");
  }

  if (promo.minimoElegibleMinor !== undefined && promo.minimoElegibleMinor !== null) {
    if (!esEnteroNoNegativo(promo.minimoElegibleMinor)) {
      return descartar(promo, origen, "valor_invalido");
    }
  }

  if (ctx.lineas.length === 0) return descartar(promo, origen, "sin_lineas");

  const incluyeItems = new Set(promo.alcance.itemIds ?? []);
  const incluyeFamilias = familiasCubiertas(ctx.familias, promo.alcance.familyIds ?? []);
  const seleccionadasFamilias = new Set(promo.alcance.familyIds ?? []);
  const incluyeCategorias = new Set(promo.alcance.categoryIds ?? []);

  const exclusiones = promo.exclusiones ?? {};
  const excluyeItems = new Set(exclusiones.itemIds ?? []);
  const excluyeFamilias = familiasCubiertas(ctx.familias, exclusiones.familyIds ?? []);
  const excluyeCategorias = new Set(exclusiones.categoryIds ?? []);

  const lin = ctx.lineas;
  const elegibles = lin.map((linea) => {
    const incluida =
      promo.alcance.todoCatalogo === true ||
      incluyeItems.has(linea.inventoryItemId) ||
      (linea.familyId !== null && incluyeFamilias.has(linea.familyId)) ||
      linea.categoryIds.some((c) => incluyeCategorias.has(c));
    if (!incluida) return false;
    const excluida =
      excluyeItems.has(linea.inventoryItemId) ||
      (linea.familyId !== null && excluyeFamilias.has(linea.familyId)) ||
      linea.categoryIds.some((c) => excluyeCategorias.has(c));
    return !excluida;
  });

  if (!elegibles.some(Boolean)) return descartar(promo, origen, "sin_alcance");

  const totalElegible = lin.reduce((suma, linea, i) => {
    return elegibles[i] ? suma + BigInt(linea.baseMinor) : suma;
  }, 0n);
  const totalElegibleMinor = numeroSeguro(totalElegible, "Base elegible");

  const minimo = promo.minimoElegibleMinor ?? null;
  if (minimo !== null && totalElegibleMinor < minimo) {
    return descartar(promo, origen, "minimo_no_alcanzado");
  }
  if (totalElegibleMinor <= 0) return descartar(promo, origen, "sin_beneficio");

  const bases = lin.map((l) => l.baseMinor);
  let descuentos: number[];
  let totalObjetivo: number;

  if (promo.kind === "percent") {
    const objetivo = numeroSeguro(
      (totalElegible * BigInt(percentBps!) + 5000n) / 10_000n,
      "Descuento porcentual",
    );
    if (objetivo <= 0) return descartar(promo, origen, "sin_beneficio");
    totalObjetivo = objetivo;
    descuentos = repartirDescuento(ctx.lineasParaPromo, elegibles, bases, totalObjetivo);
  } else if (fixedScope === "global") {
    const objetivo = Math.min(fixedValueMinor!, totalElegibleMinor);
    if (objetivo <= 0) return descartar(promo, origen, "sin_beneficio");
    totalObjetivo = objetivo;
    descuentos = repartirDescuento(ctx.lineasParaPromo, elegibles, bases, totalObjetivo);
  } else {
    descuentos = lin.map((linea, i) =>
      elegibles[i] ? Math.min(fixedValueMinor!, linea.baseMinor) : 0,
    );
    totalObjetivo = numeroSeguro(
      descuentos.reduce((s, d) => s + BigInt(d), 0n),
      "Descuento fijo por línea",
    );
    if (totalObjetivo <= 0) return descartar(promo, origen, "sin_beneficio");
  }

  const sumaRepartida = descuentos.reduce((s, d) => s + BigInt(d), 0n);
  if (sumaRepartida !== BigInt(totalObjetivo)) {
    return descartar(promo, origen, "sin_beneficio");
  }

  const mapaDescuentos = new Map<string, number>();
  const mapaEspecificidades = new Map<string, RangoEspecificidad>();
  const cobertura: string[] = [];
  let mejorEspecificidad: RangoEspecificidad | null = null;

  lin.forEach((linea, i) => {
    const descuento = descuentos[i] ?? 0;
    const ocupa = fixedScope === "global" && elegibles[i] && linea.baseMinor > 0;
    if (descuento <= 0 && !ocupa) return;
    cobertura.push(linea.lineId);
    if (descuento > 0) mapaDescuentos.set(linea.lineId, descuento);
    else mapaDescuentos.set(linea.lineId, 0);
    const especificidad = especificidadDeLinea(
      promo,
      linea,
      incluyeFamilias,
      seleccionadasFamilias,
      padres,
    );
    mapaEspecificidades.set(linea.lineId, especificidad);
    if (mejorEspecificidad === null || compararEspecificidad(especificidad, mejorEspecificidad) < 0) {
      mejorEspecificidad = especificidad;
    }
  });

  if (cobertura.length === 0 || mejorEspecificidad === null) {
    return descartar(promo, origen, "sin_beneficio");
  }

  return {
    tipo: "valida",
    promo,
    origen,
    codigo: codigoDe(promo, origen),
    cobertura,
    descuentos: mapaDescuentos,
    especificidades: mapaEspecificidades,
    mejorEspecificidad,
    total: totalObjetivo,
    esGlobal: promo.kind === "fixed" && fixedScope === "global",
  };
}

function compararCandidatosEnLinea(
  a: { evaluacion: EvaluacionValida; descuento: number; especificidad: RangoEspecificidad },
  b: { evaluacion: EvaluacionValida; descuento: number; especificidad: RangoEspecificidad },
): number {
  if (a.descuento !== b.descuento) return b.descuento - a.descuento;
  if (a.evaluacion.origen !== b.evaluacion.origen) {
    return a.evaluacion.origen === "automatica" ? -1 : 1;
  }
  const comparacionEspec = compararEspecificidad(a.especificidad, b.especificidad);
  if (comparacionEspec !== 0) return comparacionEspec;
  if (a.evaluacion.promo.id === b.evaluacion.promo.id) return 0;
  return a.evaluacion.promo.id < b.evaluacion.promo.id ? -1 : 1;
}

function ganadorDeEvaluacion(ev: EvaluacionValida): GanadorPromocion {
  return {
    promoId: ev.promo.id,
    origen: ev.origen,
    codigo: ev.codigo,
    kind: ev.promo.kind,
    percentBps: ev.promo.kind === "percent" ? (ev.promo.percentBps ?? null) : null,
    fixedValueMinor: ev.promo.kind === "fixed" ? (ev.promo.fixedValueMinor ?? null) : null,
    fixedScope: ev.promo.kind === "fixed" ? (ev.promo.fixedScope ?? null) : null,
  };
}

/**
 * Evalúa la política de promociones sobre un pedido. Sin efectos laterales:
 * el llamador decide después qué canjes confirmar. Lanza solo ante entradas
 * estructuralmente inválidas; las combinaciones sin regla salen como
 * `requiere_revision`.
 */
export function evaluarPoliticaPromociones(entrada: EntradaPolitica): ResultadoPolitica {
  if (!entrada.currency || typeof entrada.currency !== "string") {
    throw new Error("Moneda del pedido inválida");
  }
  if (!(entrada.ahora instanceof Date) || !Number.isFinite(entrada.ahora.getTime())) {
    throw new Error("Instante de evaluación inválido");
  }

  const lineas = validarLineas(entrada.lineas);
  const candidatos: Array<{ promo: PromocionPolitica; origen: OrigenPromocion }> = [
    ...entrada.automaticas.map((promo) => ({ promo, origen: "automatica" as const })),
    ...(entrada.codigoManual ? [{ promo: entrada.codigoManual, origen: "codigo" as const }] : []),
  ];

  const ids = new Set<string>();
  const duplicados: string[] = [];
  for (const { promo } of candidatos) {
    if (ids.has(promo.id)) duplicados.push(promo.id);
    ids.add(promo.id);
  }
  if (duplicados.length > 0) {
    return {
      estado: "requiere_revision",
      requiereRevision: true,
      motivos: [
        {
          codigo: "ids_duplicados",
          mensaje: "Hay promociones con el mismo identificador; no se pueden desempatar de forma estable.",
          promoIds: [...new Set(duplicados)].sort(),
        },
      ],
    };
  }

  if (lineas.length === 0) {
    const descartes: DescartePromocion[] = candidatos
      .map(({ promo, origen }) => {
        const d = descartar(promo, origen, "sin_lineas");
        return {
          promoId: d.promoId,
          origen: d.origen,
          codigo: d.codigo,
          motivo: d.motivo,
          mensaje: d.mensaje,
        };
      })
      .sort((a, b) => (a.promoId < b.promoId ? -1 : a.promoId > b.promoId ? 1 : 0));
    return {
      estado: "aplicada",
      requiereRevision: false,
      lineas: [],
      ahorroTotalMinor: 0,
      codigoAplicado: null,
      descartes,
      senalCosto: { requiereAutorizacion: false, lineasBajoCosto: [] },
    };
  }

  const padres = new Map<string, string | null>();
  for (const f of entrada.familias) padres.set(f.id, f.parentId);

  const ctx: Contexto = {
    lineas,
    lineasParaPromo: lineas.map((l) => ({
      lineId: l.lineId,
      inventoryItemId: l.inventoryItemId,
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      taxRateBps: l.taxRateBps,
      familyId: l.familyId,
    })),
    bases: lineas.map((l) => l.baseMinor),
    familias: entrada.familias,
    currency: entrada.currency,
    ahora: entrada.ahora,
    zonaNegocio: entrada.zonaNegocio,
  };

  const validas: EvaluacionValida[] = [];
  const descartesBase: EvaluacionDescarte[] = [];
  const revisiones: MotivoRevision[] = [];

  for (const { promo, origen } of candidatos) {
    const resultado = evaluarCandidato(promo, origen, ctx, padres);
    if (resultado.tipo === "valida") validas.push(resultado);
    else if (resultado.tipo === "descarte") descartesBase.push(resultado);
    else revisiones.push(resultado.motivo);
  }

  if (revisiones.length > 0) {
    return { estado: "requiere_revision", requiereRevision: true, motivos: revisiones };
  }

  const globales = validas.filter((v) => v.esGlobal);
  for (let i = 0; i < globales.length; i += 1) {
    for (let j = i + 1; j < globales.length; j += 1) {
      const a = globales[i]!;
      const b = globales[j]!;
      const enA = new Set(a.cobertura);
      if (b.cobertura.some((id) => enA.has(id))) {
        return {
          estado: "requiere_revision",
          requiereRevision: true,
          motivos: [
            {
              codigo: "globales_solapados",
              mensaje: "Dos descuentos fijos globales cubren las mismas líneas; no hay regla aprobada para combinarlos.",
              promoIds: [a.promo.id, b.promo.id].sort(),
            },
          ],
        };
      }
    }
  }

  const porLinea = validas.filter((v) => !v.esGlobal);
  const lineasOrdenadas = [...lineas].sort((a, b) => {
    if (a.inventoryItemId !== b.inventoryItemId) return a.inventoryItemId < b.inventoryItemId ? -1 : 1;
    return a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0;
  });

  type Eleccion = { evaluacion: EvaluacionValida; descuento: number; lineId: string } | null;
  const ganadores = new Map<string, Eleccion>();

  for (const linea of lineasOrdenadas) {
    const opciones = porLinea
      .map((evaluacion) => {
        const descuento = evaluacion.descuentos.get(linea.lineId) ?? 0;
        if (descuento <= 0) return null;
        const especificidad = evaluacion.especificidades.get(linea.lineId);
        if (!especificidad) return null;
        return { evaluacion, descuento, especificidad };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort(compararCandidatosEnLinea);
    ganadores.set(
      linea.lineId,
      opciones.length > 0
        ? {
            evaluacion: opciones[0]!.evaluacion,
            descuento: opciones[0]!.descuento,
            lineId: linea.lineId,
          }
        : null,
    );
  }

  const globalesOrdenados = [...globales].sort((a, b) =>
    a.promo.id < b.promo.id ? -1 : a.promo.id > b.promo.id ? 1 : 0,
  );
  const perdidaGlobal = new Map<string, { motivo: MotivoDescarte; ahorroActualMinor?: number }>();

  for (const global of globalesOrdenados) {
    const enGlobal = new Set(global.cobertura);
    const locales = [...enGlobal]
      .map((lineId) => ganadores.get(lineId) ?? null)
      .filter((g): g is NonNullable<Eleccion> => g !== null && g.descuento > 0);
    const totalLocal = numeroSeguro(
      locales.reduce((s, g) => s + BigInt(g.descuento), 0n),
      "Ahorro por línea",
    );
    const localTieneAutomatica = locales.some((g) => g.evaluacion.origen === "automatica");

    let ganaGlobal: boolean;
    if (global.total > totalLocal) {
      ganaGlobal = true;
    } else if (global.total < totalLocal) {
      ganaGlobal = false;
    } else if (global.origen === "automatica" && !localTieneAutomatica) {
      ganaGlobal = true;
    } else if (global.origen === "codigo" && localTieneAutomatica) {
      ganaGlobal = false;
    } else if (locales.length === 0) {
      ganaGlobal = false;
    } else {
      const mejorLocal = locales
        .map((g) => g.evaluacion.especificidades.get(g.lineId))
        .filter((r): r is RangoEspecificidad => r !== undefined)
        .sort(compararEspecificidad)[0];
      if (!mejorLocal) ganaGlobal = false;
      else ganaGlobal = compararEspecificidad(global.mejorEspecificidad, mejorLocal) < 0;
    }

    if (ganaGlobal) {
      for (const lineId of global.cobertura) {
        ganadores.set(lineId, {
          evaluacion: global,
          descuento: global.descuentos.get(lineId) ?? 0,
          lineId,
        });
      }
    } else if (global.total < totalLocal) {
      perdidaGlobal.set(global.promo.id, {
        motivo: global.origen === "codigo" ? "no_mejora" : "superada_por_otra",
        ...(global.origen === "codigo" ? { ahorroActualMinor: totalLocal } : {}),
      });
    } else {
      perdidaGlobal.set(global.promo.id, {
        motivo: global.origen === "codigo" && localTieneAutomatica ? "empate_automatica" : "superada_por_otra",
      });
    }
  }

  const usados = new Set<string>();
  for (const eleccion of ganadores.values()) {
    if (eleccion !== null) usados.add(eleccion.evaluacion.promo.id);
  }

  const descartes: DescartePromocion[] = descartesBase.map((d) => ({
    promoId: d.promoId,
    origen: d.origen,
    codigo: d.codigo,
    motivo: d.motivo,
    mensaje: d.mensaje,
    ...(d.ahorroActualMinor !== undefined ? { ahorroActualMinor: d.ahorroActualMinor } : {}),
  }));

  for (const evaluacion of validas) {
    if (usados.has(evaluacion.promo.id)) continue;
    const promoId = evaluacion.promo.id;
    const origen = evaluacion.origen;
    const codigo = evaluacion.codigo;

    if (evaluacion.esGlobal) {
      const perdida = perdidaGlobal.get(promoId) ?? { motivo: "superada_por_otra" as const };
      descartes.push({
        promoId,
        origen,
        codigo,
        motivo: perdida.motivo,
        mensaje: MENSAJE_DESCARTE_POLITICA[perdida.motivo],
        ...(perdida.ahorroActualMinor !== undefined
          ? { ahorroActualMinor: perdida.ahorroActualMinor }
          : {}),
      });
      continue;
    }

    const lineasPropias = [...evaluacion.descuentos.entries()].filter(([, d]) => d > 0);
    let motivo: MotivoDescarte = "superada_por_otra";
    let ahorroActualMinor: number | undefined;
    let superadaPorGlobal = false;
    let algunaMejor = false;
    let empateConAutomatica = false;
    let ahorroGanadores = 0n;

    for (const [lineId, descuentoPropio] of lineasPropias) {
      const ganador = ganadores.get(lineId) ?? null;
      if (ganador === null) continue;
      ahorroGanadores += BigInt(ganador.descuento);
      if (ganador.evaluacion.esGlobal && ganador.evaluacion.promo.id !== promoId) {
        superadaPorGlobal = true;
      }
      if (ganador.descuento > descuentoPropio) algunaMejor = true;
      if (
        ganador.descuento === descuentoPropio &&
        ganador.evaluacion.promo.id !== promoId &&
        origen === "codigo" &&
        ganador.evaluacion.origen === "automatica"
      ) {
        empateConAutomatica = true;
      }
    }

    if (superadaPorGlobal) {
      motivo = "superada_por_global";
    } else if (algunaMejor) {
      if (origen === "codigo") {
        motivo = "no_mejora";
        ahorroActualMinor = numeroSeguro(ahorroGanadores, "Ahorro actual");
      } else {
        motivo = "superada_por_otra";
      }
    } else if (empateConAutomatica) {
      motivo = "empate_automatica";
    }

    descartes.push({
      promoId,
      origen,
      codigo,
      motivo,
      mensaje: MENSAJE_DESCARTE_POLITICA[motivo],
      ...(ahorroActualMinor !== undefined ? { ahorroActualMinor } : {}),
    });
  }

  descartes.sort((a, b) => {
    if (a.promoId !== b.promoId) return a.promoId < b.promoId ? -1 : 1;
    return a.origen < b.origen ? -1 : a.origen > b.origen ? 1 : 0;
  });

  const lineasResueltas: LineaResuelta[] = [];
  const lineasBajoCosto: string[] = [];
  let ahorroTotal = 0n;

  for (const linea of lineasOrdenadas) {
    const eleccion = ganadores.get(linea.lineId) ?? null;
    const descuento = eleccion?.descuento ?? 0;
    const baseMinor = linea.baseMinor;
    const netBaseMinor = numeroSeguro(BigInt(baseMinor) - BigInt(descuento), "Base neta");
    ahorroTotal += BigInt(descuento);

    if (descuento > 0 && linea.costMinor !== null) {
      const neto = BigInt(baseMinor) - BigInt(descuento);
      const costoTotal = BigInt(linea.costMinor) * BigInt(linea.quantity);
      if (neto < costoTotal) lineasBajoCosto.push(linea.lineId);
    }

    lineasResueltas.push({
      lineId: linea.lineId,
      inventoryItemId: linea.inventoryItemId,
      baseMinor,
      discountMinor: descuento,
      netBaseMinor,
      ganador: eleccion ? ganadorDeEvaluacion(eleccion.evaluacion) : null,
    });
  }

  const codigoAplicado =
    entrada.codigoManual && usados.has(entrada.codigoManual.id)
      ? (entrada.codigoManual.code ?? null)
      : null;

  return {
    estado: "aplicada",
    requiereRevision: false,
    lineas: lineasResueltas,
    ahorroTotalMinor: numeroSeguro(ahorroTotal, "Ahorro total"),
    codigoAplicado,
    descartes,
    senalCosto: {
      requiereAutorizacion: lineasBajoCosto.length > 0,
      lineasBajoCosto,
    },
  };
}

/**
 * Valida las fechas de una promoción nueva: inicio y fin obligatorios, fechas
 * de calendario válidas y fin igual o posterior al inicio. El fin es el último
 * día local incluido (la evaluación usa `finExclusivoDelDiaLocal`).
 */
export function validarVigenciaNuevaPromocion(vigencia: {
  validFrom?: string | null;
  validTo?: string | null;
}): { ok: true } | { ok: false; motivo: "vigencia_incompleta"; mensaje: string } {
  const { validFrom, validTo } = vigencia;
  if (
    !validFrom ||
    !validTo ||
    sumarDia(validFrom) === null ||
    sumarDia(validTo) === null ||
    validFrom > validTo
  ) {
    return {
      ok: false,
      motivo: "vigencia_incompleta",
      mensaje: MENSAJE_DESCARTE_POLITICA.vigencia_incompleta,
    };
  }
  return { ok: true };
}
