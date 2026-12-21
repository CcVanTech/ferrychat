/**
 * 094 — Vigencia de un código de descuento en su zona horaria explícita.
 *
 * Las fechas se guardan como días de calendario (`AAAA-MM-DD`) inclusivos y
 * la ventana se evalúa contra un único instante (`ahora`): inicio = primer
 * instante del día `validFrom` en la zona del código (incluido); fin = primer
 * instante del día siguiente a `validTo` (excluido). Sin emular zonas a mano:
 * el cálculo usa `Intl` con la zona IANA del código. Si una fila histórica
 * trajera una zona inválida, se usa `UTC` como respaldo documentado (nunca la
 * zona del proceso).
 */

import { esFechaValida } from "@/lib/pedidos-entrega";

export type VigenciaPromo = {
  validFrom: string | null;
  validTo: string | null;
  timeZone: string;
};

export const ZONA_POR_DEFECTO = "UTC";

export function zonaHorariaValida(zona: unknown): zona is string {
  if (typeof zona !== "string" || zona.length === 0 || zona.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zona }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** Zona efectiva: la explícita si es IANA válida; si no, UTC documentado. */
export function zonaEfectiva(zona: string | null | undefined): string {
  return zonaHorariaValida(zona) ? zona : ZONA_POR_DEFECTO;
}

function partesLocales(ms: number, timeZone: string) {
  const formateador = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const partes = formateador.formatToParts(new Date(ms));
  const valor = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((p) => p.type === tipo)?.value ?? "";
  return {
    year: Number(valor("year")),
    month: Number(valor("month")),
    day: Number(valor("day")),
    hour: Number(valor("hour")),
    minute: Number(valor("minute")),
    second: Number(valor("second")),
  };
}

/** Fecha local `AAAA-MM-DD` de un instante en una zona. */
export function fechaLocalEn(ms: number, timeZone: string): string {
  const p = partesLocales(ms, timeZone);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${String(p.year).padStart(4, "0")}-${dos(p.month)}-${dos(p.day)}`;
}

/** Suma un día a una fecha de calendario `AAAA-MM-DD`; `null` si no es válida. */
export function sumarDia(fecha: string): string | null {
  if (!esFechaValida(fecha)) return null;
  const [anio, mes, dia] = fecha.split("-").map(Number) as [number, number, number];
  const siguiente = new Date(Date.UTC(anio, mes - 1, dia + 1));
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${String(siguiente.getUTCFullYear()).padStart(4, "0")}-${dos(siguiente.getUTCMonth() + 1)}-${dos(siguiente.getUTCDate())}`;
}

/**
 * Primer instante UTC (ms) cuyo día local en `timeZone` es `fecha` o posterior.
 * Búsqueda binaria sobre una ventana de ±36 h: resuelve cambios de horario de
 * verano y zonas donde la medianoche no existe (el día empieza en su primer
 * instante real). `fecha` debe ser válida.
 */
export function inicioDelDiaLocal(fecha: string, timeZone: string): number {
  if (!esFechaValida(fecha)) throw new Error(`Fecha inválida: ${fecha}`);
  const zona = zonaEfectiva(timeZone);
  const [anio, mes, dia] = fecha.split("-").map(Number) as [number, number, number];
  const centro = Date.UTC(anio, mes - 1, dia);
  let bajo = centro - 36 * 3_600_000;
  let alto = centro + 36 * 3_600_000;
  // Primer ms con fecha local >= objetivo. La fecha local avanza de forma no
  // decreciente con el reloj (aunque haya saltos de hora).
  while (bajo < alto) {
    const medio = Math.floor((bajo + alto) / 2);
    if (fechaLocalEn(medio, zona) >= fecha) alto = medio;
    else bajo = medio + 1;
  }
  return bajo;
}

/** Primer instante (ms) del día siguiente a `validTo` en su zona: fin excluyente. */
export function finExclusivoDelDiaLocal(fecha: string, timeZone: string): number {
  const siguiente = sumarDia(fecha);
  if (!siguiente) throw new Error(`Fecha inválida: ${fecha}`);
  return inicioDelDiaLocal(siguiente, timeZone);
}

/** `null` si el código está dentro de su ventana en `ahora`; si no, `aun_no` o `vencida`. */
export function estadoDeVentana(
  vigencia: VigenciaPromo,
  ahora: Date,
): "aun_no" | "vencida" | null {
  const ms = ahora.getTime();
  if (!Number.isFinite(ms)) throw new Error("Instante de evaluación inválido");
  const zona = zonaEfectiva(vigencia.timeZone);
  if (vigencia.validFrom) {
    if (!esFechaValida(vigencia.validFrom)) return "aun_no";
    if (ms < inicioDelDiaLocal(vigencia.validFrom, zona)) return "aun_no";
  }
  if (vigencia.validTo) {
    if (!esFechaValida(vigencia.validTo)) return "vencida";
    if (ms >= finExclusivoDelDiaLocal(vigencia.validTo, zona)) return "vencida";
  }
  return null;
}
