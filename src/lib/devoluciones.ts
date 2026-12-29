import { z } from "zod";
import { canConfigure } from "@/lib/auth/roles";
import { TOLERANCIA_RELOJ_MS, importeDeAbono } from "@/lib/cobro";

/**
 * 109 — Devoluciones manuales (C05).
 *
 * Motor puro: estados derivados, topes, guardas e idempotencia. No conoce
 * Drizzle, no escribe tablas y no ejecuta transferencias. Las garantías de
 * concurrencia e invariantes de datos (bloqueo `FOR NO KEY UPDATE` del pedido,
 * índice único parcial de idempotencia y transacción de alta/anulación) viven
 * en la capa de servidor/BD de la siguiente etapa; aquí se decide qué es válido
 * y qué se rechaza con datos ya leídos.
 */

export type MovimientoDeImporte = {
  amountMinor: number;
  /** Con fecha (o `true`) la fila está anulada y no cuenta. */
  voidedAt?: Date | string | null;
};

export const ESTADOS_DE_DEVOLUCION = [
  "sin_devolucion",
  "devolucion_pendiente",
  "devolucion_parcial",
  "devuelto",
] as const;

export type EstadoDeDevolucion = (typeof ESTADOS_DE_DEVOLUCION)[number];

export const ETIQUETA_ESTADO_DE_DEVOLUCION: Record<EstadoDeDevolucion, string> = {
  sin_devolucion: "Sin devolución pendiente",
  devolucion_pendiente: "Devolución pendiente",
  devolucion_parcial: "Devolución parcial",
  devuelto: "Devuelto",
};

function sumaActiva(movimientos: readonly MovimientoDeImporte[]): number {
  let total = 0;
  for (const movimiento of movimientos) {
    if (movimiento.voidedAt) continue;
    if (!Number.isSafeInteger(movimiento.amountMinor) || movimiento.amountMinor <= 0) continue;
    const siguiente = total + movimiento.amountMinor;
    // Defensivo: nunca devolver una suma que dejó de ser un entero seguro exacto.
    if (!Number.isSafeInteger(siguiente)) continue;
    total = siguiente;
  }
  return total;
}

export type EntradaDeDevolucion = {
  estadoPedido: string;
  abonos: readonly MovimientoDeImporte[];
  devoluciones: readonly MovimientoDeImporte[];
};

export type ResumenDeDevolucion = {
  estado: EstadoDeDevolucion;
  abonadoMinor: number;
  devueltoMinor: number;
  porDevolverMinor: number;
};

/**
 * Estado derivado solo para pedidos `cancelado` con abonos activos. El resto
 * (borrador, confirmado, preparando, entregado o cancelado sin abonos) queda en
 * `sin_devolucion` y con `porDevolverMinor = 0`: no hay obligación de devolver
 * mientras el pedido no esté cancelado (D-1 aprobada). Ignora filas anuladas e
 * importes inválidos, como `resumenDeCobro` con los abonos.
 */
export function resumenDeDevolucion({
  estadoPedido, abonos, devoluciones,
}: EntradaDeDevolucion): ResumenDeDevolucion {
  const abonadoMinor = sumaActiva(abonos);
  const devueltoMinor = sumaActiva(devoluciones);
  const canceladoConAbonos = estadoPedido === "cancelado" && abonadoMinor > 0;
  let estado: EstadoDeDevolucion = "sin_devolucion";
  if (canceladoConAbonos) {
    if (devueltoMinor <= 0) estado = "devolucion_pendiente";
    else if (devueltoMinor < abonadoMinor) estado = "devolucion_parcial";
    else estado = "devuelto";
  }
  return {
    estado,
    abonadoMinor,
    devueltoMinor,
    porDevolverMinor: canceladoConAbonos ? Math.max(0, abonadoMinor - devueltoMinor) : 0,
  };
}

export type MotivoRechazoAltaDevolucion =
  | "importe_invalido"
  | "estado_sin_devolucion"
  | "devuelto"
  | "supera_por_devolver";

export type ResultadoAltaDevolucion =
  | { ok: true; resumen: ResumenDeDevolucion; porDevolverRestanteMinor: number }
  | { ok: false; reason: MotivoRechazoAltaDevolucion };

/**
 * Guarda pura de un alta: solo cancelados con abonos activos, importe entero
 * positivo y suma resultante <= abonado activo. El servidor debe ejecutarla
 * dentro de la transacción con el pedido bloqueado; esta función no sustituye
 * ese bloqueo ni la restricción de idempotencia de la BD.
 */
export function validarAltaDevolucion(
  entrada: EntradaDeDevolucion & { amountMinor: number },
): ResultadoAltaDevolucion {
  const { amountMinor, ...resto } = entrada;
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, reason: "importe_invalido" };
  }
  const resumen = resumenDeDevolucion(resto);
  if (resumen.estado === "sin_devolucion") return { ok: false, reason: "estado_sin_devolucion" };
  if (resumen.estado === "devuelto") return { ok: false, reason: "devuelto" };
  if (amountMinor > resumen.porDevolverMinor) return { ok: false, reason: "supera_por_devolver" };
  const actualizado = resumenDeDevolucion({
    ...resto,
    devoluciones: [...resto.devoluciones, { amountMinor }],
  });
  return { ok: true, resumen: actualizado, porDevolverRestanteMinor: actualizado.porDevolverMinor };
}

export type ResultadoProteccionDeAbono = { ok: true } | { ok: false; reason: "devolucion_activa" };

/**
 * Guarda para anular un abono sin dejar `abonado activo < devuelto`. Se usa
 * dentro del mismo bloqueo del pedido que la anulación del abono (D-3/C05-08).
 * `abonos` incluye el abono que se pretende anular; una devolución anulada no
 * cuenta en `devoluciones`.
 */
export function puedeAnularAbonoConDevoluciones(entrada: {
  abonos: readonly MovimientoDeImporte[];
  abonoAmountMinor: number;
  devoluciones: readonly MovimientoDeImporte[];
}): ResultadoProteccionDeAbono {
  const abonadoActivo = sumaActiva(entrada.abonos);
  const devuelto = sumaActiva(entrada.devoluciones);
  const importe = Number.isSafeInteger(entrada.abonoAmountMinor) && entrada.abonoAmountMinor > 0
    ? entrada.abonoAmountMinor : 0;
  if (abonadoActivo - importe < devuelto) return { ok: false, reason: "devolucion_activa" };
  return { ok: true };
}

export type DevolucionParaAnular = {
  voidedAt?: Date | string | null;
  voidReason?: string | null;
  voidIdempotencyKey?: string | null;
};

export type ResultadoEvaluarAnulacion =
  | { accion: "anular"; created: true }
  | { accion: "repetida"; created: false }
  | { accion: "rechazo"; reason: "clave_reutilizada" | "devolucion_anulada" };

function normalizarTexto(valor: string | null | undefined): string {
  return (valor ?? "").trim();
}

function normalizarClave(valor: string | null | undefined): string {
  return normalizarTexto(valor);
}

/**
 * Idempotencia de la anulación: una devolución no se borra ni se edita; se
 * anula una sola vez conservando la fila. Si ya está anulada:
 * - misma clave de anulación y mismo motivo → repetición (200, `created:false`);
 * - misma clave con otro motivo → `409 clave_reutilizada`;
 * - sin clave coincidente (u otra clave) → `409 devolucion_anulada`.
 * Que una clave de anulación no se comparta entre devoluciones de un pedido lo
 * garantiza el índice único parcial previsto en la BD.
 */
export function evaluarAnulacionDevolucion(entrada: {
  devolucion: DevolucionParaAnular;
  motivo: string;
  idempotencyKey?: string | null;
}): ResultadoEvaluarAnulacion {
  const { devolucion } = entrada;
  if (!devolucion.voidedAt) return { accion: "anular", created: true };
  const clave = normalizarClave(entrada.idempotencyKey);
  const claveGuardada = normalizarClave(devolucion.voidIdempotencyKey);
  if (clave && claveGuardada && clave === claveGuardada) {
    return normalizarTexto(entrada.motivo) === normalizarTexto(devolucion.voidReason)
      ? { accion: "repetida", created: false }
      : { accion: "rechazo", reason: "clave_reutilizada" };
  }
  return { accion: "rechazo", reason: "devolucion_anulada" };
}

export type DevolucionComparable = {
  amountMinor: number;
  method: string;
  reason: string;
  reference?: string | null;
};

export type ResultadoReintentoAlta = "nueva" | "repetida" | "clave_reutilizada";

/**
 * Compara una devolución previa con la misma clave de idempotencia (si
 * existe) contra la petición nueva. Mismos datos = importe, método, motivo y
 * referencia normalizada (la fecha y el actor no forman parte de la clave). La
 * repetición devuelve la fila original aunque después se haya anulado. La
 * unicidad de la clave por pedido y la carrera de dos altas simultáneas las
 * garantizan el índice parcial y el bloqueo del pedido en la etapa de BD.
 */
export function compararAltaDevolucion(
  previa: DevolucionComparable | null | undefined,
  nueva: DevolucionComparable,
): ResultadoReintentoAlta {
  if (!previa) return "nueva";
  const misma = previa.amountMinor === nueva.amountMinor
    && normalizarTexto(previa.method) === normalizarTexto(nueva.method)
    && normalizarTexto(previa.reason) === normalizarTexto(nueva.reason)
    && normalizarTexto(previa.reference) === normalizarTexto(nueva.reference);
  return misma ? "repetida" : "clave_reutilizada";
}

export type RevisionFechaDevolucion =
  | { ok: true }
  | { ok: false; reason: "fecha_invalida" | "fecha_futura" | "fecha_anterior_al_pedido" };

/**
 * La fecha del hecho se registra con la tolerancia de reloj de los abonos
 * (5 min): no puede ser futura ni anterior a la creación del pedido.
 */
export function revisarFechaDeDevolucion(entrada: {
  paidAt: Date;
  pedidoCreadoEn: Date;
  ahora: Date;
}): RevisionFechaDevolucion {
  const pagada = entrada.paidAt.getTime();
  const creada = entrada.pedidoCreadoEn.getTime();
  const ahora = entrada.ahora.getTime();
  if (!Number.isFinite(pagada) || !Number.isFinite(creada) || !Number.isFinite(ahora)) {
    return { ok: false, reason: "fecha_invalida" };
  }
  if (pagada > ahora + TOLERANCIA_RELOJ_MS) return { ok: false, reason: "fecha_futura" };
  if (pagada < creada - TOLERANCIA_RELOJ_MS) return { ok: false, reason: "fecha_anterior_al_pedido" };
  return { ok: true };
}

export const claveDeDevolucionSchema = z.string().trim().min(1).max(200);

export const pedidoDeDevolucionSchema = z.object({ id: z.string().min(1).max(100) });
export const devolucionDePedidoSchema = pedidoDeDevolucionSchema.extend({
  refundId: z.string().min(1).max(100),
});

export const registrarDevolucionSchema = z.strictObject({
  amountMinor: z.number().int("El importe debe ser un entero en unidades menores.")
    .positive("El importe debe ser positivo.").max(Number.MAX_SAFE_INTEGER),
  method: z.string().trim().regex(/^[a-z0-9_]{1,40}$/, "Método de devolución inválido."),
  reason: z.string().trim().min(1, "Escribe el motivo de la devolución.").max(300),
  reference: z.string().trim().max(200).optional(),
  paidAt: z.iso.datetime({ offset: true }).transform((s) => new Date(s))
    .refine((d) => d.getTime() <= Date.now() + TOLERANCIA_RELOJ_MS, "La fecha de la devolución no puede ser futura.")
    .optional(),
  idempotencyKey: claveDeDevolucionSchema.optional(),
});

export const anularDevolucionSchema = z.strictObject({
  reason: z.string().trim().min(1, "Escribe el motivo de la anulación.").max(300),
  idempotencyKey: claveDeDevolucionSchema.optional(),
});

/** Mismo parser exacto de importes menores que los abonos (dos decimales, sin interpretar miles). */
export function importeDeDevolucion(texto: string): number | null {
  return importeDeAbono(texto);
}

// PROVISIONAL hasta cablear permisos (098): mismo criterio que `puedeAnularAbono`.
export function puedeRegistrarDevolucion(rol: string | null | undefined): boolean {
  return canConfigure(rol);
}

// PROVISIONAL hasta cablear permisos (098): owner/admin.
export function puedeAnularDevolucion(rol: string | null | undefined): boolean {
  return canConfigure(rol);
}
