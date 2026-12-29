import {
  diasEntreCiviles,
  esFechaCivilValida,
  fechaCivil,
  partesCiviles,
  sumarDiasCiviles,
} from "@/lib/fechas";

/**
 * #14 — Reglas puras del calendario de rango de Resultados.
 *
 * Todo se calcula con fechas civiles ISO (`AAAA-MM-DD`) y componentes UTC:
 * nunca pasa por `new Date()` local, que en otra zona correría un día.
 * La semana empieza en lunes y la rejilla siempre mide 6 semanas (42 celdas)
 * para que el calendario no cambie de alto al pasar de un mes a otro.
 */

/** El servidor admite como máximo 366 días (ambos extremos incluidos). */
export const MAX_DIAS_RANGO = 366;

export type RangoFechas = { from: string; to: string };
export type Extremo = "from" | "to";

export const DIAS_SEMANA = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"] as const;

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
] as const;

/** Día de la semana con lunes = 0 … domingo = 6. */
export function diaDeSemana(iso: string): number {
  const p = partesCiviles(iso);
  if (!p) return 0;
  return (new Date(Date.UTC(p.anio, p.mes - 1, p.dia)).getUTCDay() + 6) % 7;
}

const DIAS_POR_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** Días (1..31) del mes indicado, con bisiesto. */
export function diasDelMes(anio: number, mes: number): number {
  if (mes === 2) return (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0 ? 29 : 28;
  return DIAS_POR_MES[mes - 1] ?? 0;
}

/** Rejilla de 6 × 7 del mes: fechas civiles del mes y `null` en los huecos. */
export function rejillaDelMes(anio: number, mes: number): (string | null)[] {
  const total = diasDelMes(anio, mes);
  const primero = fechaCivil(anio, mes, 1);
  const hueco = diaDeSemana(primero);
  const celdas: (string | null)[] = new Array(hueco).fill(null);
  for (let d = 1; d <= total; d += 1) celdas.push(fechaCivil(anio, mes, d));
  while (celdas.length < 42) celdas.push(null);
  return celdas;
}

/** Suma meses sin desbordar el año. */
export function moverMes(anio: number, mes: number, delta: number): { anio: number; mes: number } {
  const total = anio * 12 + (mes - 1) + delta;
  return { anio: Math.floor(total / 12), mes: (((total % 12) + 12) % 12) + 1 };
}

export function nombreMes(anio: number, mes: number): string {
  const m = MESES[mes - 1] ?? "";
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} de ${anio}`;
}

/** «24 nov 2026», siempre día-mes-año; nunca ISO en la interfaz. */
export function fechaLegible(iso: string): string {
  const p = partesCiviles(iso);
  if (!p) return iso;
  return `${p.dia} ${MESES[p.mes - 1]?.slice(0, 3) ?? ""} ${p.anio}`;
}

/** Etiqueta completa de un día para lector de pantalla: «lunes, 24 de noviembre de 2026». */
export function fechaCompleta(iso: string): string {
  const p = partesCiviles(iso);
  if (!p) return iso;
  const semana = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
  return `${semana[diaDeSemana(iso)]}, ${p.dia} de ${MESES[p.mes - 1]} de ${p.anio}`;
}

/** Ordena los extremos (si el fin quedó antes que el inicio, se intercambian). */
export function ordenarRango(a: string, b: string): RangoFechas {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** Días del rango, ambos extremos incluidos. */
export function diasDelRango(rango: RangoFechas): number {
  const d = diasEntreCiviles(rango.from, rango.to);
  if (d === null) return 0;
  return Math.abs(d) + 1;
}

/** ¿El rango cabe en lo que admite el servidor (366 días)? */
export function rangoValido(rango: RangoFechas, hoy: string, maxDias = MAX_DIAS_RANGO): boolean {
  return (
    esFechaCivilValida(rango.from) &&
    esFechaCivilValida(rango.to) &&
    rango.to <= hoy &&
    diasDelRango(rango) <= maxDias
  );
}

/**
 * ¿Se puede elegir `dia` editando `extremo`? Nunca después de hoy y nunca un
 * resultado de más de 366 días.
 */
export function diaElegible(
  rango: RangoFechas,
  extremo: Extremo,
  dia: string,
  opts: { hoy: string; maxDias?: number }
): boolean {
  if (!esFechaCivilValida(dia)) return false;
  if (dia > opts.hoy) return false;
  const maxDias = opts.maxDias ?? MAX_DIAS_RANGO;
  // Al editar el inicio, el fin queda fijo y los extremos se ordenan al final.
  const otro = extremo === "from" ? rango.to : rango.from;
  return diasDelRango(ordenarRango(dia, otro)) <= maxDias;
}

/**
 * Resultado de tocar un día del calendario.
 * - Editando «Desde»: actualiza el inicio y pasa SOLO a «Hasta» (no aplica).
 * - Editando «Hasta»: cierra el rango; si el fin quedó antes que el inicio,
 *   se intercambian; `aplicado` es true.
 * Si el día no se puede elegir, devuelve el motivo y no cambia nada.
 */
export type Eleccion =
  | { ok: true; rango: RangoFechas; extremo: Extremo | null; aplicado: boolean }
  | { ok: false; motivo: "despues_de_hoy" | "rango_muy_largo" | "fecha_invalida" };

export function elegirDia(
  rango: RangoFechas,
  extremo: Extremo,
  dia: string,
  opts: { hoy: string; maxDias?: number }
): Eleccion {
  if (!esFechaCivilValida(dia)) return { ok: false, motivo: "fecha_invalida" };
  if (dia > opts.hoy) return { ok: false, motivo: "despues_de_hoy" };
  const maxDias = opts.maxDias ?? MAX_DIAS_RANGO;
  const otro = extremo === "from" ? rango.to : rango.from;
  if (diasDelRango(ordenarRango(dia, otro)) > maxDias) return { ok: false, motivo: "rango_muy_largo" };
  if (extremo === "from") {
    return { ok: true, rango: { from: dia, to: otro }, extremo: "to", aplicado: false };
  }
  return { ok: true, rango: ordenarRango(otro, dia), extremo: null, aplicado: true };
}

/** Rango que ocupa el sombreado y los extremos mientras se elige (ya ordenado). */
export function rangoVisible(rango: RangoFechas): RangoFechas {
  return ordenarRango(rango.from, rango.to);
}

/** ¿`dia` es un extremo (relleno) o un día intermedio (sombreado)? */
export function posicionEnRango(rango: RangoFechas, dia: string): "from" | "to" | "medio" | null {
  const v = rangoVisible(rango);
  if (dia === v.from) return v.from === v.to ? "from" : "from";
  if (dia === v.to) return "to";
  return dia > v.from && dia < v.to ? "medio" : null;
}

/** Componentes (año, mes y día) de una fecha civil. */
export function mesDe(iso: string): { anio: number; mes: number; dia: number } {
  const p = partesCiviles(iso);
  return p ?? { anio: 1970, mes: 1, dia: 1 };
}

/**
 * Mueve el foco del teclado `delta` días desde `desde` sin salir de los días
 * elegibles. Devuelve `null` si no hay ninguno en esa dirección.
 */
export function moverFoco(
  desde: string,
  delta: number,
  rango: RangoFechas,
  extremo: Extremo,
  opts: { hoy: string; maxDias?: number }
): string | null {
  let actual: string | null = desde;
  for (let pasos = 0; pasos < 800 && actual; pasos += 1) {
    actual = sumarDiasCiviles(actual, Math.sign(delta));
    if (!actual) return null;
    if (diaElegible(rango, extremo, actual, opts)) return actual;
    if (Math.sign(delta) > 0 && actual > opts.hoy) return null;
  }
  return null;
}
