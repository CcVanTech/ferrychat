/**
 * 099 — Motor fiscal PURO por línea (sin React ni base de datos).
 *
 * Contrato: `docs/contratos/impuestos/contrato-v1.md`. La integración
 * comercial usa este motor solo para estimar y cotejar, no para cobrar.
 *
 * - Cada artículo apunta a una `claveFiscal`; cada clave tiene periodos por
 *   día civil de la organización: `[desde, hasta)`, sin solaparse.
 * - Exento y tarifa 0 son tratamientos distintos. Sin periodo vigente se
 *   rechaza: nunca se asume 0, exento ni la tarifa anterior.
 * - Precios SIN impuesto, en unidades menores enteras. El descuento de la línea
 *   llega ya calculado (el reparto es de `promos.ts`) y se resta antes.
 * - El impuesto se redondea por línea, mitad hacia arriba; los totales son la
 *   suma de las líneas y nunca se recalculan sobre el agregado.
 */

import { z } from "zod";
import { esFechaCivilValida, esZonaValida, fechaCivilEnZona } from "@/lib/fechas";
import { ivaMitadArriba } from "@/lib/promos";

export type TratamientoFiscal =
  | { readonly tipo: "gravado"; readonly tarifaBps: number }
  | { readonly tipo: "exento" };

export type PeriodoFiscal = {
  readonly id: string;
  readonly claveFiscal: string;
  /** Primer día civil en que rige (incluido). */
  readonly desde: string;
  /** Primer día civil en que ya no rige (excluido); `null` = sin fin. */
  readonly hasta: string | null;
  readonly tratamiento: TratamientoFiscal;
};

export type LineaFiscal = {
  readonly lineId: string;
  readonly inventoryItemId: string;
  /** `null` = artículo sin clasificar: no se puede calcular. */
  readonly claveFiscal: string | null;
  readonly quantity: number;
  readonly unitPriceMinor: number;
  readonly discountMinor: number;
};

export type LineaFotografiada = {
  readonly lineId: string;
  readonly inventoryItemId: string;
  readonly claveFiscal: string;
  readonly periodoId: string;
  readonly tratamiento: TratamientoFiscal;
  readonly quantity: number;
  readonly unitPriceMinor: number;
  readonly baseMinor: number;
  readonly discountMinor: number;
  readonly netBaseMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
};

export type GrupoFiscal = {
  readonly tratamiento: TratamientoFiscal;
  readonly netBaseMinor: number;
  readonly taxMinor: number;
};

/** Fotografía financiera: JSON plano, autosuficiente y versionado. */
export type FotografiaFiscal = {
  /** Versión de las reglas de cálculo y redondeo. */
  readonly version: 1;
  readonly fecha: string;
  readonly zona: string;
  readonly currency: string;
  readonly lineas: readonly LineaFotografiada[];
  readonly desglose: readonly GrupoFiscal[];
  readonly subtotalMinor: number;
  readonly discountMinor: number;
  readonly netBaseMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
};

export type CodigoErrorFiscal =
  | "zona_invalida"
  | "instante_invalido"
  | "moneda_invalida"
  | "periodo_invalido"
  | "periodos_solapados"
  | "linea_invalida"
  | "sin_clasificacion"
  | "sin_tarifa_vigente"
  | "fuera_de_rango";

export class ErrorFiscal extends Error {
  constructor(
    readonly codigo: CodigoErrorFiscal,
    detalle: string,
  ) {
    super(detalle);
    this.name = "ErrorFiscal";
  }
}

const entero = (n: number) => Number.isSafeInteger(n) && n >= 0;

const texto = (v: unknown): v is string => typeof v === "string" && v !== "";

function tratamientoValido(t: TratamientoFiscal | null | undefined): boolean {
  if (t?.tipo === "exento") return true;
  return t?.tipo === "gravado" && entero(t.tarifaBps) && t.tarifaBps <= 10_000;
}

const FORMA_MONEDA = /^[A-Z]{3}$/;

const importe = z.number().refine(entero);
const identidad = z.string().min(1);
const esquemaTratamiento = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("exento") }),
  z.object({ tipo: z.literal("gravado"), tarifaBps: importe.refine((n) => n <= 10_000) }),
]);

/** Forma de una fotografía leída de fuera; la aritmética se comprueba aparte. */
const esquemaFotografia = z.object({
  version: z.literal(1),
  fecha: z.string().refine((f) => esFechaCivilValida(f)),
  zona: identidad,
  currency: z.string().regex(FORMA_MONEDA),
  lineas: z.array(
    z.object({
      lineId: identidad,
      inventoryItemId: identidad,
      claveFiscal: identidad,
      periodoId: identidad,
      tratamiento: esquemaTratamiento,
      quantity: importe,
      unitPriceMinor: importe,
      baseMinor: importe,
      discountMinor: importe,
      netBaseMinor: importe,
      taxMinor: importe,
      totalMinor: importe,
    }),
  ),
  desglose: z.array(z.object({ tratamiento: esquemaTratamiento, netBaseMinor: importe, taxMinor: importe })),
  subtotalMinor: importe,
  discountMinor: importe,
  netBaseMinor: importe,
  taxMinor: importe,
  totalMinor: importe,
});

/**
 * Comprueba forma, IDs únicos en TODO el conjunto (también entre claves) y
 * ausencia de solapes por clave; los huecos se permiten.
 */
export function validarPeriodos(periodos: readonly PeriodoFiscal[]): void {
  if (!Array.isArray(periodos)) throw new ErrorFiscal("periodo_invalido", "Faltan los periodos fiscales");
  const porClave = new Map<string, PeriodoFiscal[]>();
  const ids = new Set<string>();
  for (const p of periodos) {
    if (!p) throw new ErrorFiscal("periodo_invalido", "Periodo fiscal ausente");
    const valido =
      texto(p.id) &&
      !ids.has(p.id) &&
      texto(p.claveFiscal) &&
      esFechaCivilValida(p.desde) &&
      (p.hasta === null || (esFechaCivilValida(p.hasta) && p.hasta > p.desde)) &&
      tratamientoValido(p.tratamiento);
    if (!valido) throw new ErrorFiscal("periodo_invalido", `Periodo fiscal inválido: ${p.id}`);
    ids.add(p.id);
    const lista = porClave.get(p.claveFiscal);
    if (lista) lista.push(p);
    else porClave.set(p.claveFiscal, [p]);
  }
  for (const lista of porClave.values()) {
    lista.sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0));
    for (let i = 1; i < lista.length; i++) {
      const previo = lista[i - 1]!;
      const actual = lista[i]!;
      if (previo.hasta === null || actual.desde < previo.hasta) {
        throw new ErrorFiscal("periodos_solapados", `Periodos solapados: ${previo.id} y ${actual.id}`);
      }
    }
  }
}

function seguro(n: bigint): number {
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new ErrorFiscal("fuera_de_rango", "Importe fuera del rango seguro");
  }
  return Number(n);
}

const sumar = (valores: readonly number[]) => seguro(valores.reduce((s, v) => s + BigInt(v), 0n));

const claveDeTratamiento = (t: TratamientoFiscal) =>
  t.tipo === "exento" ? "exento" : `gravado:${t.tarifaBps}`;

const copiar = (t: TratamientoFiscal): TratamientoFiscal =>
  t.tipo === "exento" ? { tipo: "exento" } : { tipo: "gravado", tarifaBps: t.tarifaBps };

function calcularImportes(
  quantity: number,
  unitPriceMinor: number,
  discountMinor: number,
  tratamiento: TratamientoFiscal,
  lineId: string,
) {
  if (!entero(quantity) || quantity === 0 || !entero(unitPriceMinor) || !entero(discountMinor)) {
    throw new ErrorFiscal("linea_invalida", `Línea inválida: ${lineId}`);
  }
  const baseMinor = seguro(BigInt(unitPriceMinor) * BigInt(quantity));
  if (discountMinor > baseMinor) {
    throw new ErrorFiscal("linea_invalida", `El descuento excede la base: ${lineId}`);
  }
  const netBaseMinor = baseMinor - discountMinor;
  const taxMinor = ivaMitadArriba(netBaseMinor, tratamiento.tipo === "exento" ? null : tratamiento.tarifaBps);
  return { baseMinor, netBaseMinor, taxMinor, totalMinor: sumar([netBaseMinor, taxMinor]) };
}

function agrupar(lineas: readonly LineaFotografiada[]): GrupoFiscal[] {
  const grupos = new Map<string, LineaFotografiada[]>();
  for (const l of lineas) {
    const clave = claveDeTratamiento(l.tratamiento);
    const lista = grupos.get(clave);
    if (lista) lista.push(l);
    else grupos.set(clave, [l]);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, lista]) => ({
      tratamiento: copiar(lista[0]!.tratamiento),
      netBaseMinor: sumar(lista.map((l) => l.netBaseMinor)),
      taxMinor: sumar(lista.map((l) => l.taxMinor)),
    }));
}

function totalizar(lineas: readonly LineaFotografiada[]) {
  return {
    desglose: agrupar(lineas),
    subtotalMinor: sumar(lineas.map((l) => l.baseMinor)),
    discountMinor: sumar(lineas.map((l) => l.discountMinor)),
    netBaseMinor: sumar(lineas.map((l) => l.netBaseMinor)),
    taxMinor: sumar(lineas.map((l) => l.taxMinor)),
    totalMinor: sumar(lineas.map((l) => l.totalMinor)),
  };
}

function congelar<T>(valor: T): T {
  if (typeof valor === "object" && valor !== null) {
    Object.values(valor).forEach(congelar);
    Object.freeze(valor);
  }
  return valor;
}

/**
 * Calcula un documento con la tarifa vigente el día civil de `ahora` en la
 * zona de la organización. El llamador entrega solo periodos de SU organización.
 */
export function calcularFiscal(input: {
  lineas: readonly LineaFiscal[];
  periodos: readonly PeriodoFiscal[];
  currency: string;
  zona: string;
  ahora: Date;
}): FotografiaFiscal {
  const { currency, zona, ahora, periodos } = input;
  // `fechas.ts` cae a una zona por defecto; en lo fiscal eso cambiaría el día.
  if (!esZonaValida(zona)) throw new ErrorFiscal("zona_invalida", "Zona horaria inválida o ausente");
  const fecha = ahora instanceof Date ? fechaCivilEnZona(ahora, zona) : null;
  if (!fecha) throw new ErrorFiscal("instante_invalido", "Instante de evaluación inválido");
  if (!FORMA_MONEDA.test(currency)) throw new ErrorFiscal("moneda_invalida", "Moneda inválida");
  validarPeriodos(periodos);

  if (!Array.isArray(input.lineas)) throw new ErrorFiscal("linea_invalida", "Faltan las líneas");
  const vistas = new Set<string>();
  const lineas = input.lineas.map((l: LineaFiscal): LineaFotografiada => {
    if (!l || !texto(l.lineId) || !texto(l.inventoryItemId) || vistas.has(l.lineId)) {
      throw new ErrorFiscal("linea_invalida", `Identidad de línea inválida o repetida: ${l?.lineId}`);
    }
    vistas.add(l.lineId);
    if (!l.claveFiscal) {
      throw new ErrorFiscal("sin_clasificacion", `Artículo sin clasificación fiscal: ${l.inventoryItemId}`);
    }
    const periodo = periodos.find(
      (p) => p.claveFiscal === l.claveFiscal && p.desde <= fecha && (p.hasta === null || fecha < p.hasta),
    );
    if (!periodo) {
      throw new ErrorFiscal("sin_tarifa_vigente", `Sin tarifa vigente el ${fecha} para ${l.claveFiscal}`);
    }
    return {
      lineId: l.lineId,
      inventoryItemId: l.inventoryItemId,
      claveFiscal: l.claveFiscal,
      periodoId: periodo.id,
      tratamiento: copiar(periodo.tratamiento),
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      discountMinor: l.discountMinor,
      ...calcularImportes(l.quantity, l.unitPriceMinor, l.discountMinor, periodo.tratamiento, l.lineId),
    };
  });

  return congelar({ version: 1, fecha, zona, currency, lineas, ...totalizar(lineas) });
}

/**
 * ¿La fotografía guardada cuadra consigo misma? No consulta tarifas ni precios
 * actuales. Sirve para reimprimir sin recalcular.
 */
export function fotografiaCuadra(dato: unknown): boolean {
  const leida = esquemaFotografia.safeParse(dato);
  if (!leida.success) return false;
  const foto: FotografiaFiscal = leida.data;
  if (new Set(foto.lineas.map((l) => l.lineId)).size !== foto.lineas.length) return false;
  try {
    for (const l of foto.lineas) {
      const r = calcularImportes(l.quantity, l.unitPriceMinor, l.discountMinor, l.tratamiento, l.lineId);
      if (
        r.baseMinor !== l.baseMinor ||
        r.netBaseMinor !== l.netBaseMinor ||
        r.taxMinor !== l.taxMinor ||
        r.totalMinor !== l.totalMinor
      ) {
        return false;
      }
    }
    const t = totalizar(foto.lineas);
    return (
      t.subtotalMinor === foto.subtotalMinor &&
      t.discountMinor === foto.discountMinor &&
      t.netBaseMinor === foto.netBaseMinor &&
      t.taxMinor === foto.taxMinor &&
      t.totalMinor === foto.totalMinor &&
      t.desglose.length === foto.desglose.length &&
      t.desglose.every((g, i) => {
        const guardado = foto.desglose[i]!;
        return (
          claveDeTratamiento(g.tratamiento) === claveDeTratamiento(guardado.tratamiento) &&
          g.netBaseMinor === guardado.netBaseMinor &&
          g.taxMinor === guardado.taxMinor
        );
      })
    );
  } catch (error) {
    if (error instanceof ErrorFiscal) return false;
    throw error;
  }
}

/** Lo que el operador vio; el orden de las líneas no cuenta. */
export function huellaMaterial(foto: FotografiaFiscal): string {
  const lineas = foto.lineas
    .map((l) =>
      JSON.stringify([
        l.lineId,
        l.inventoryItemId,
        l.claveFiscal,
        l.quantity,
        l.unitPriceMinor,
        l.discountMinor,
        claveDeTratamiento(l.tratamiento),
        l.taxMinor,
        l.totalMinor,
      ]),
    )
    .sort();
  return JSON.stringify([foto.version, foto.currency, lineas]);
}

/**
 * ¿El borrador revisado quedó desactualizado frente al cálculo actual?
 * Una fotografía que no cuadra siempre pide revisión.
 */
export function requiereRevision(revisada: FotografiaFiscal, actual: FotografiaFiscal): boolean {
  if (!fotografiaCuadra(revisada) || !fotografiaCuadra(actual)) return true;
  return huellaMaterial(revisada) !== huellaMaterial(actual);
}
