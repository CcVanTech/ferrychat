import { z } from "zod";
import { CURRENCIES } from "@/lib/money";
import {
  CODIGO_PROMO_MAX, CODIGO_PROMO_MIN, codigoPromoValido, normalizarCodigo, type TipoPromo,
} from "@/lib/promos";
import { esFechaValida } from "@/lib/pedidos-entrega";
import { zonaHorariaValida } from "@/lib/promos-fechas";

/** 094 — Validación Zod de las superficies de administración de códigos. */

export const CODIGO_ERROR = `Código inválido: de ${CODIGO_PROMO_MIN} a ${CODIGO_PROMO_MAX} caracteres con letras, números, _ o -`;

const codigo = z.string().trim().min(1, "Escribe el código").max(80)
  .transform(normalizarCodigo)
  .refine(codigoPromoValido, CODIGO_ERROR);

const fecha = z.string().refine(esFechaValida, "Fecha inválida (usa AAAA-MM-DD)").nullable();
const idCorto = z.string().min(1).max(100);
const textoNullable = (max: number) => z.string().trim().max(max).nullable().optional();

export const idPromoSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "ID de código inválido");

export const crearPromoSchema = z.object({
  /** 117 — opcional en automáticas: el servidor genera una clave interna que nunca se muestra. */
  code: codigo.optional(),
  description: textoNullable(200),
  network: textoNullable(40),
  kind: z.enum(["percent", "fixed"]),
  percentBps: z.number().int("El porcentaje debe ser entero en puntos base").min(1).max(10_000).nullable().optional(),
  fixedValueMinor: z.number().int("El monto fijo debe ser entero en unidades menores").positive().max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  currency: z.enum(CURRENCIES).nullable().optional(),
  appliesToAll: z.boolean(),
  itemIds: z.array(idCorto).max(1000).default([]),
  familyIds: z.array(idCorto).max(1000).default([]),
  categoryIds: z.array(idCorto).max(1000).default([]),
  excludeItemIds: z.array(idCorto).max(1000).default([]),
  excludeFamilyIds: z.array(idCorto).max(1000).default([]),
  excludeCategoryIds: z.array(idCorto).max(1000).default([]),
  origin: z.enum(["codigo", "automatica"]).optional(),
  fixedScope: z.enum(["global", "linea"]).nullable().optional(),
  perCustomerLimit: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  minimumEligibleMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  active: z.boolean().optional(),
  validFrom: fecha.optional(),
  validTo: fecha.optional(),
  timeZone: z.string().trim().max(64).refine(zonaHorariaValida, "Zona horaria IANA inválida").optional(),
  maxUses: z.number().int().min(1).max(2_000_000_000).nullable().optional(),
}).strict()
  .refine((v) => v.origin === "automatica" || Boolean(v.code), {
    message: "Escribe el código", path: ["code"],
  })
  .refine((v) => !v.validFrom || !v.validTo || v.validFrom <= v.validTo, {
    message: "La vigencia no puede terminar antes de empezar",
  });

export const editarPromoSchema = z.object({
  code: codigo.optional(),
  description: textoNullable(200),
  network: textoNullable(40),
  kind: z.enum(["percent", "fixed"]).optional(),
  percentBps: z.number().int("El porcentaje debe ser entero en puntos base").min(1).max(10_000).nullable().optional(),
  fixedValueMinor: z.number().int("El monto fijo debe ser entero en unidades menores").positive().max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  currency: z.enum(CURRENCIES).nullable().optional(),
  appliesToAll: z.boolean().optional(),
  itemIds: z.array(idCorto).max(1000).optional(),
  familyIds: z.array(idCorto).max(1000).optional(),
  categoryIds: z.array(idCorto).max(1000).optional(),
  excludeItemIds: z.array(idCorto).max(1000).optional(),
  excludeFamilyIds: z.array(idCorto).max(1000).optional(),
  excludeCategoryIds: z.array(idCorto).max(1000).optional(),
  origin: z.enum(["codigo", "automatica"]).optional(),
  fixedScope: z.enum(["global", "linea"]).nullable().optional(),
  perCustomerLimit: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  minimumEligibleMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  active: z.boolean().optional(),
  validFrom: fecha.optional(),
  validTo: fecha.optional(),
  timeZone: z.string().trim().max(64).refine(zonaHorariaValida, "Zona horaria IANA inválida").optional(),
  maxUses: z.number().int().min(1).max(2_000_000_000).nullable().optional(),
}).strict().refine((v) => Object.values(v).some((x) => x !== undefined), {
  message: "Indica al menos un campo a cambiar",
});

const analisisBase = z.object({
  appliesToAll: z.boolean(),
  itemIds: z.array(idCorto).max(1000).default([]),
  familyIds: z.array(idCorto).max(1000).default([]),
  categoryIds: z.array(idCorto).max(1000).default([]),
  excludeItemIds: z.array(idCorto).max(1000).default([]),
  excludeFamilyIds: z.array(idCorto).max(1000).default([]),
  excludeCategoryIds: z.array(idCorto).max(1000).default([]),
  minimumEligibleMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
}).strict();

/** 117 — Entrada estricta del análisis previo de promoción (sin datos de pedido). */
export const analisisPromoSchema = z.discriminatedUnion("kind", [
  analisisBase.extend({
    kind: z.literal("percent"),
    percentBps: z.number().int("El porcentaje debe ser entero en puntos base").min(1).max(10_000),
    fixedValueMinor: z.null().optional(),
    currency: z.null().optional(),
    fixedScope: z.null().optional(),
  }),
  analisisBase.extend({
    kind: z.literal("fixed"),
    percentBps: z.null().optional(),
    fixedValueMinor: z.number().int("El monto fijo debe ser entero en unidades menores").positive().max(Number.MAX_SAFE_INTEGER),
    currency: z.enum(CURRENCIES),
    fixedScope: z.enum(["global", "linea"]).nullable().optional(),
  }),
]);
export type AnalisisPromoSchema = z.output<typeof analisisPromoSchema>;

export type PromoEntrada = z.output<typeof crearPromoSchema>;
export type PromoPatch = z.output<typeof editarPromoSchema>;
export type { TipoPromo };
