import { z } from "zod";
import { esFechaValida, etiquetaDeFecha, opcionDeFecha } from "@/lib/pedidos-entrega";
import { ESTADOS_DE_ENVIO } from "@/lib/negocio-ajustes";

/**
 * 092 — Lógica pura de Envíos (sin React ni red): qué pedidos se despachan,
 * en qué día y cómo se agrupan.
 *
 * Supuestos (documentados en specs/092-envios-y-etiquetas/spec.md):
 *  - Se despachan los pedidos A DOMICILIO en Confirmado o Preparando.
 *  - Día de despacho = `ship_date` si está fijado; si no, `delivery_date`;
 *    si ninguno, el grupo «Sin fecha».
 *  - El estado de envío («Pendiente» / «En camino») es independiente del
 *    `status` del pedido: nunca lo toca.
 */

export const ESTADOS_DE_DESPACHO = ["confirmado", "preparando"] as const;
export type EstadoDeEnvio = (typeof ESTADOS_DE_ENVIO)[number];

export const ETIQUETA_DE_ENVIO: Record<EstadoDeEnvio, string> = {
  pendiente: "Pendiente",
  en_camino: "En camino",
};

export const TOPE_DE_PEDIDOS_POR_CAMBIO = 100;

/** ¿Entra en Envíos (y admite etiqueta)? */
export function esEnvioElegible(p: { status: string; deliveryType: string }): boolean {
  return p.deliveryType === "domicilio" && (ESTADOS_DE_DESPACHO as readonly string[]).includes(p.status);
}

/** Día de despacho (`AAAA-MM-DD`) o `null` si no hay ninguno. */
export function diaDeDespacho(p: { shipDate?: string | null; deliveryDate?: string | null }): string | null {
  return p.shipDate || p.deliveryDate || null;
}

/** De dónde sale el día mostrado: lo fijado en Envíos, la fecha pactada con el cliente o nada. */
export function origenDelDia(p: { shipDate?: string | null; deliveryDate?: string | null }): "despacho" | "entrega" | null {
  return p.shipDate ? "despacho" : p.deliveryDate ? "entrega" : null;
}

export type GrupoDeDia<T> = { dia: string | null; pedidos: T[] };

/**
 * Agrupa por día de despacho: días ascendentes y «Sin fecha» (`dia: null`) al
 * final. Dentro de cada día se conserva el orden de entrada.
 */
export function agruparPorDia<T extends { shipDate?: string | null; deliveryDate?: string | null }>(
  pedidos: readonly T[]
): GrupoDeDia<T>[] {
  const porDia = new Map<string | null, T[]>();
  for (const p of pedidos) {
    const dia = diaDeDespacho(p);
    const grupo = porDia.get(dia);
    if (grupo) grupo.push(p); else porDia.set(dia, [p]);
  }
  const dias = [...porDia.keys()].filter((d): d is string => d !== null).sort();
  const grupos = dias.map((dia) => ({ dia, pedidos: porDia.get(dia)! }));
  const sinFecha = porDia.get(null);
  return sinFecha ? [...grupos, { dia: null, pedidos: sinFecha }] : grupos;
}

const fechaSchema = z.string().refine(esFechaValida, "Fecha inválida (usa AAAA-MM-DD)");

/** Cambio de uno o varios pedidos: al menos una de las dos llaves; `shipDate: null` borra la fecha de despacho. */
export const cambioDeEnvioSchema = z.strictObject({
  orderIds: z.array(z.string().min(1).max(100)).min(1).max(TOPE_DE_PEDIDOS_POR_CAMBIO)
    .refine((ids) => new Set(ids).size === ids.length, "Hay pedidos repetidos"),
  shipDate: fechaSchema.nullable().optional(),
  shipmentState: z.enum(ESTADOS_DE_ENVIO).optional(),
}).refine((c) => c.shipDate !== undefined || c.shipmentState !== undefined, {
  message: "Indica el día de despacho o el estado de envío",
});
export type CambioDeEnvio = z.infer<typeof cambioDeEnvioSchema>;

/**
 * Título del grupo: «Hoy · lunes 21 dic», «Mañana · martes 22 dic», «viernes 25 dic»
 * o «Sin fecha». El día de la semana sale del calendario (la fecha no lleva zona).
 */
export function tituloDeDia(dia: string | null, ahora: Date): string {
  if (!dia || !esFechaValida(dia)) return "Sin fecha";
  const [anio, mes, d] = dia.split("-").map(Number) as [number, number, number];
  const semana = new Intl.DateTimeFormat("es", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(anio, mes - 1, d)));
  const corta = etiquetaDeFecha(dia, ahora);
  // «Hoy» y «Mañana» no traen fecha: se les agrega; «21 dic» ya la trae.
  const opcion = opcionDeFecha(dia, ahora);
  return opcion === "hoy" || opcion === "manana" ? `${corta} · ${semana} ${etiquetaDeFechaCorta(dia)}` : `${semana} ${corta}`;
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
function etiquetaDeFechaCorta(dia: string): string {
  const [, mes, d] = dia.split("-").map(Number) as [number, number, number];
  return `${d} ${MESES_CORTOS[mes - 1]}`;
}
