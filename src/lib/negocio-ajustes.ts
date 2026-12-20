import { z } from "zod";

/**
 * 086 — Formas de los tres jsonb de `business_setting`. Cada esquema acepta `{}`
 * y rellena los valores por defecto, así una fila nueva (o vacía) siempre es
 * válida. Sin RUC. Sin días de recordatorio (esperan respuesta de negocio).
 */

const texto = (max: number) => z.string().trim().max(max);

export const formaDePagoSchema = z.object({
  /** Clave estable que guarda `order_payment.method`. */
  key: z.string().trim().min(1).max(40).regex(/^[a-z0-9_]+$/),
  label: texto(60).min(1),
  active: z.boolean().default(true),
});

const transferenciaSchema = z.object({
  bank: texto(80).default(""),
  accountType: texto(40).default(""),
  accountNumber: texto(40).default(""),
  holder: texto(120).default(""),
  holderId: texto(30).default(""),
  note: texto(300).default(""),
});

export const pagosSchema = z.object({
  methods: z.array(formaDePagoSchema).max(20).default([
    { key: "efectivo", label: "Efectivo", active: true },
    { key: "transferencia", label: "Transferencia", active: true },
    { key: "tarjeta", label: "Tarjeta", active: true },
    { key: "otro", label: "Otro", active: true },
  ]),
  transfer: transferenciaSchema.default(() => transferenciaSchema.parse({})),
}).refine(({ methods }) => new Set(methods.map((m) => m.key)).size === methods.length, {
  path: ["methods"], message: "Las claves de las formas de pago no pueden repetirse.",
});

export const empresaSchema = z.object({
  tradeName: texto(120).default(""),
  address: texto(300).default(""),
  /** Teléfono del remitente que se imprime en la etiqueta. */
  senderPhone: texto(40).default(""),
});

/** 092 — Etiquetas por hoja A4 que admite la rejilla (ver `src/lib/etiquetas.ts`). */
export const ETIQUETAS_POR_HOJA_ADMITIDAS = [4, 6, 8, 10, 12, 16] as const;

export const impresionSchema = z.object({
  labelFormat: z.enum(["etiqueta", "hoja"]).default("etiqueta"),
  labelSize: z.enum(["a6", "10x15", "a4"]).default("10x15"),
  /** 092 — aditivo en el jsonb (sin migración): etiquetas por hoja A4 por defecto. */
  labelsPerSheet: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12), z.literal(16)]).default(8),
});

export type AjustesDePagos = z.infer<typeof pagosSchema>;
export type AjustesDeEmpresa = z.infer<typeof empresaSchema>;
export type AjustesDeImpresion = z.infer<typeof impresionSchema>;

export const ORIGENES_DE_CONTACTO = ["instagram", "facebook", "tiktok", "whatsapp", "otro"] as const;
export const origenSchema = z.enum(ORIGENES_DE_CONTACTO);

export const ESTADOS_DE_ENVIO = ["pendiente", "en_camino"] as const;
export const estadoDeEnvioSchema = z.enum(ESTADOS_DE_ENVIO);

export const direccionSchema = z.object({
  label: texto(60).nullish(),
  street: texto(300).min(1),
  city: texto(120).nullish(),
  sector: texto(120).nullish(),
  reference: texto(300).nullish(),
  isPrimary: z.boolean().optional(),
});
export type DireccionDeContacto = z.infer<typeof direccionSchema>;

/** Valores por defecto de una organización sin fila. */
export function ajustesPorDefecto() {
  return {
    payments: pagosSchema.parse({}),
    company: empresaSchema.parse({}),
    printing: impresionSchema.parse({}),
  };
}
