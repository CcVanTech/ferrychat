import { z } from "zod";
import { esFechaCivilValida, esZonaValida } from "@/lib/fechas";
import {
  ErrorFiscal, validarPeriodos, type FotografiaFiscal, type PeriodoFiscal,
} from "@/lib/impuestos";
import { isCurrency } from "@/lib/money";
import { ivaMitadArriba, type PromoPreviewDto } from "@/lib/promos";
import { cotejarVentaFiscal, previsualizarVentaFiscal } from "@/lib/venta-fiscal";

const dia = z.string().refine(esFechaCivilValida, "Usa una fecha civil válida");
const tratamiento = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("gravado"), tarifaBps: z.number().int().min(0).max(10_000) }),
  z.strictObject({ tipo: z.literal("exento") }),
]);
export const vigenciasArticuloSchema = z.array(z.strictObject({
  desde: dia,
  hasta: dia.nullable(),
  tratamiento,
})).max(60);
export type VigenciaArticulo = z.infer<typeof vigenciasArticuloSchema>[number];

export const configurarArticuloFiscalSchema = z.strictObject({
  zona: z.string().trim().max(64).refine(esZonaValida, "Usa una zona horaria IANA válida").nullable(),
  periodos: vigenciasArticuloSchema,
  revision: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export type ConfiguracionFiscalArticulo = z.infer<typeof configurarArticuloFiscalSchema>;

export function periodosDeArticulo(itemId: string, vigencias: readonly VigenciaArticulo[]): PeriodoFiscal[] {
  return vigencias.map((v) => ({ ...v, claveFiscal: itemId, id: `${itemId}:${v.desde}` }));
}

export function ordenarVigencias(itemId: string, vigencias: readonly VigenciaArticulo[]) {
  validarPeriodos(periodosDeArticulo(itemId, vigencias));
  return [...vigencias].sort((a, b) => a.desde.localeCompare(b.desde));
}

type LineaBase = {
  lineId: string;
  inventoryItemId: string;
  quantity: number;
  unitPriceMinor: number | null;
  taxRateBps: number | null;
  periodosFiscales: VigenciaArticulo[] | null;
};
type Bloqueada = {
  estado: "bloqueada"; codigo: string; mensaje: string; fotografia?: FotografiaFiscal;
};
type Concordante = { estado: "revisable"; fotografia: FotografiaFiscal };

export type EvaluacionFiscal = Bloqueada | Concordante | null;
export type FiscalPedidoDto = {
  preview: Bloqueada | (Concordante & { token: string }) | null;
  historial: Array<{ eventoId: string; fotografia: FotografiaFiscal }>;
};

/**
 * El cálculo 099 es comparativo mientras el contador no apruebe F-01–F-07.
 * Ni siquiera una coincidencia por redondeo suple una configuración distinta.
 */
export function evaluarFiscalPedido(input: {
  lineas: readonly LineaBase[];
  zona: string | null;
  currency: string;
  monedaNegocio: string;
  ahora: Date;
  promo: PromoPreviewDto | null;
}): EvaluacionFiscal {
  if (!input.lineas.some((l) => l.periodosFiscales !== null)) return null;
  if (input.promo?.status === "invalida") {
    return { estado: "bloqueada", codigo: "promo_invalida", mensaje: "Corrige o quita el código para estimar el IVA." };
  }
  try {
    if (!input.zona) throw new ErrorFiscal("zona_invalida", "Configura la zona tributaria en Inventario.");
    if (!isCurrency(input.currency)) throw new ErrorFiscal("moneda_invalida", "La moneda del pedido no está admitida.");
    if (input.currency !== input.monedaNegocio) {
      throw new ErrorFiscal("moneda_invalida", "La moneda del borrador ya no coincide con la del inventario. No se convierten importes; crea un nuevo borrador.");
    }

    const periodos = new Map<string, PeriodoFiscal>();
    const lineas = input.lineas.map((l) => {
      if (l.periodosFiscales === null) {
        return { ...l, claveFiscal: null };
      }
      const vigencias = vigenciasArticuloSchema.safeParse(l.periodosFiscales);
      if (!vigencias.success) throw new ErrorFiscal("periodo_invalido", "Hay vigencias tributarias inválidas en el catálogo.");
      for (const periodo of periodosDeArticulo(l.inventoryItemId, ordenarVigencias(l.inventoryItemId, vigencias.data))) {
        periodos.set(periodo.id, periodo);
      }
      return { ...l, claveFiscal: l.inventoryItemId };
    });
    const foto = previsualizarVentaFiscal({
      ...input, zona: input.zona, lineas, periodos: [...periodos.values()],
      descuentos: input.promo?.lines,
    });
    const registrada = input.promo ?? importesSinPromo(input.lineas);
    const tasas = new Map(input.lineas.map((l) => [l.lineId, l.taxRateBps]));
    const tasasCoinciden = foto.lineas.every((l) =>
      tasas.get(l.lineId) === (l.tratamiento.tipo === "exento" ? null : l.tratamiento.tarifaBps));
    if (!tasasCoinciden || !cotejarVentaFiscal(foto, {
      ...registrada, currency: input.promo?.currency ?? input.currency,
      lineas: registrada.lines.map((l) => ({
        ...l, lineSubtotalMinor: l.baseMinor, lineDiscountMinor: l.discountMinor, lineTaxMinor: l.taxMinor,
      })),
    }).coincide) {
      return {
        estado: "bloqueada", codigo: "fiscal_no_concuerda", fotografia: foto,
        mensaje: "La estimación o el tratamiento no concuerdan con el IVA comercial del catálogo. Revisa los artículos antes de confirmar.",
      };
    }
    return { estado: "revisable", fotografia: foto };
  } catch (error) {
    if (!(error instanceof ErrorFiscal)) throw error;
    return { estado: "bloqueada", codigo: error.codigo, mensaje: error.message };
  }
}

function importesSinPromo(lineas: readonly LineaBase[]) {
  const lines = lineas.map((l) => {
    const { unitPriceMinor } = l;
    if (unitPriceMinor === null) throw new ErrorFiscal("linea_invalida", "No se puede cotejar una línea sin precio.");
    const baseMinor = unitPriceMinor * l.quantity;
    return { ...l, unitPriceMinor, baseMinor, discountMinor: 0, taxMinor: ivaMitadArriba(baseMinor, l.taxRateBps) };
  });
  const subtotalMinor = lines.reduce((n, l) => n + l.baseMinor, 0);
  const taxMinor = lines.reduce((n, l) => n + l.taxMinor, 0);
  return { lines, subtotalMinor, taxMinor, discountMinor: 0, totalMinor: subtotalMinor + taxMinor };
}
