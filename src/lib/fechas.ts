import { ZONA_POR_DEFECTO } from "./region";

/**
 * 097 — Regla única de fechas de FerryChat.
 *
 * Entrada: toda fecha se captura como `AAAA-MM-DD` (ver `CampoFecha`).
 * Salida: «día mes» (`22 dic`) y, si el año no es el actual en la zona del
 * negocio, «día mes, año» (`22 dic, 2027`). Fecha y hora se une con « · ».
 *
 * Las fechas civiles (`AAAA-MM-DD`, sin hora ni zona) se tratan como
 * componentes (año, mes, día) y NUNCA pasan por `new Date()` en la zona local:
 * eso las correría un día en otra zona. Los instantes (Date o ISO con hora) sí
 * se formatean en la zona del negocio, explícita o la de por defecto.
 */

/** Zona del negocio si no llega una configurada (la misma de Agenda). */
export { ZONA_POR_DEFECTO };

export const MESES_CORTOS = [
  "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic",
] as const;

export const MESES_LARGOS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
  "septiembre", "octubre", "noviembre", "diciembre",
] as const;

const FORMA_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
const DIAS_POR_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export type PartesFecha = { anio: number; mes: number; dia: number };
export type PartesInstante = PartesFecha & { hora: number; minuto: number };

/** Relativos que la UI ya usaba: solo los que correspondan a cada pantalla. */
export type RelativaFecha = "hoy-ayer" | "hoy-manana" | false;

export type OpcionesFecha = {
  /** Zona IANA del negocio. Si falta o no es válida, `ZONA_POR_DEFECTO`. */
  zona?: string;
  /** «Hoy» de referencia (instante o fecha civil). Por omisión, el reloj actual. */
  hoy?: Date | string;
  /** Mantiene «Hoy»/«Ayer» o «Hoy»/«Mañana» donde la UI ya los usa. */
  relativa?: RelativaFecha;
};

export function esBisiesto(anio: number): boolean {
  return (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
}

export function diasDelMes(anio: number, mes: number): number {
  if (mes === 2) return esBisiesto(anio) ? 29 : 28;
  return DIAS_POR_MES[mes - 1] ?? 0;
}

/** ¿`AAAA-MM-DD` es una fecha real del calendario? */
export function esFechaCivilValida(valor: unknown): valor is string {
  if (typeof valor !== "string") return false;
  const m = FORMA_CIVIL.exec(valor);
  if (!m) return false;
  return partesCiviles(valor) !== null;
}

/** Componentes de una fecha civil `AAAA-MM-DD`, sin zona ni `Date` local. */
export function partesCiviles(valor: string): PartesFecha | null {
  const m = FORMA_CIVIL.exec(valor);
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12) return null;
  if (dia < 1 || dia > diasDelMes(anio, mes)) return null;
  return { anio, mes, dia };
}

export function esFechaCivil(valor: unknown): valor is string {
  return typeof valor === "string" && FORMA_CIVIL.test(valor);
}

/** Compone una fecha civil a partir de sus componentes. */
export function fechaCivil(anio: number, mes: number, dia: number): string {
  return `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Suma días a una fecha civil (aritmética de calendario, sin zona). */
export function sumarDiasCiviles(valor: string, dias: number): string | null {
  const p = partesCiviles(valor);
  if (!p) return null;
  const d = new Date(Date.UTC(p.anio, p.mes - 1, p.dia + dias));
  return fechaCivil(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Diferencia `b - a` en días entre fechas civiles. */
export function diasEntreCiviles(a: string, b: string): number | null {
  const pa = partesCiviles(a);
  const pb = partesCiviles(b);
  if (!pa || !pb) return null;
  return Math.round(
    (Date.UTC(pb.anio, pb.mes - 1, pb.dia) - Date.UTC(pa.anio, pa.mes - 1, pa.dia)) / 86_400_000
  );
}

const ZONAS_VALIDAS = new Map<string, boolean>();
const FORMATOS = new Map<string, Intl.DateTimeFormat>();

export function esZonaValida(zona: unknown): zona is string {
  if (typeof zona !== "string" || zona.length === 0 || zona.length > 64) return false;
  const previo = ZONAS_VALIDAS.get(zona);
  if (previo !== undefined) return previo;
  let ok = true;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zona }).format(0);
  } catch {
    ok = false;
  }
  ZONAS_VALIDAS.set(zona, ok);
  return ok;
}

export function zonaEfectiva(zona?: string): string {
  return esZonaValida(zona) ? zona : ZONA_POR_DEFECTO;
}

function formatoDe(zona: string): Intl.DateTimeFormat {
  let f = FORMATOS.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: zona,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    FORMATOS.set(zona, f);
  }
  return f;
}

/** Componentes de un instante en una zona (día calendario + hora/minuto). */
export function partesEnZona(valor: Date | string, zona?: string): PartesInstante | null {
  const fecha = typeof valor === "string" ? new Date(valor) : valor;
  if (Number.isNaN(fecha.getTime())) return null;
  const mapa: Record<string, string> = {};
  for (const parte of formatoDe(zonaEfectiva(zona)).formatToParts(fecha)) {
    mapa[parte.type] = parte.value;
  }
  const anio = Number(mapa.year);
  const mes = Number(mapa.month);
  const dia = Number(mapa.day);
  const hora = Number(mapa.hour) % 24;
  const minuto = Number(mapa.minute);
  if (![anio, mes, dia, hora, minuto].every(Number.isFinite)) return null;
  if (mes < 1 || mes > 12) return null;
  return { anio, mes, dia, hora, minuto };
}

/** Fecha civil `AAAA-MM-DD` de un instante en la zona del negocio. */
export function fechaCivilEnZona(valor: Date | string, zona?: string): string | null {
  const p = partesEnZona(valor, zona);
  return p ? fechaCivil(p.anio, p.mes, p.dia) : null;
}

/** «Hoy» en la zona del negocio como `AAAA-MM-DD`. */
export function hoyEnZona(ahora: Date = new Date(), zona?: string): string {
  return fechaCivilEnZona(ahora, zona) ?? fechaCivil(ahora.getUTCFullYear(), ahora.getUTCMonth() + 1, ahora.getUTCDate());
}

function partesDeHoy(hoy: Date | string | undefined, zona: string): PartesFecha {
  if (typeof hoy === "string") {
    const civil = partesCiviles(hoy);
    if (civil) return civil;
    const instante = partesEnZona(hoy, zona);
    if (instante) return { anio: instante.anio, mes: instante.mes, dia: instante.dia };
  } else if (hoy instanceof Date) {
    const instante = partesEnZona(hoy, zona);
    if (instante) return { anio: instante.anio, mes: instante.mes, dia: instante.dia };
  }
  const ahora = new Date();
  const partes = partesEnZona(ahora, zona);
  if (partes) return { anio: partes.anio, mes: partes.mes, dia: partes.dia };
  return { anio: ahora.getUTCFullYear(), mes: ahora.getUTCMonth() + 1, dia: ahora.getUTCDate() };
}

function mismoDia(a: PartesFecha, b: PartesFecha): boolean {
  return a.anio === b.anio && a.mes === b.mes && a.dia === b.dia;
}

function fechaDesplazada(base: PartesFecha, dias: number): PartesFecha {
  const d = new Date(Date.UTC(base.anio, base.mes - 1, base.dia + dias));
  return { anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
}

function partesDeValor(valor: string | Date, zona: string): { partes: PartesFecha; civil: boolean } | null {
  if (typeof valor === "string" && FORMA_CIVIL.test(valor)) {
    const civil = partesCiviles(valor);
    return civil ? { partes: civil, civil: true } : null;
  }
  const instante = partesEnZona(valor, zona);
  return instante ? { partes: { anio: instante.anio, mes: instante.mes, dia: instante.dia }, civil: false } : null;
}

function formatearPartes(p: PartesFecha, anioHoy: number): string {
  const mes = MESES_CORTOS[p.mes - 1] ?? "";
  const base = `${p.dia} ${mes}`;
  return p.anio === anioHoy ? base : `${base}, ${p.anio}`;
}

/**
 * Formatea una fecha civil (`AAAA-MM-DD`) o un instante (`Date`/ISO):
 * «22 dic» si es del año en curso en la zona del negocio, «22 dic, 2027» si no.
 * Conserva «Hoy»/«Ayer» o «Hoy»/«Mañana» solo con `relativa`.
 * Devuelve `""` si el valor no es una fecha legible.
 */
export function formatearFecha(valor: string | Date | null | undefined, opts: OpcionesFecha = {}): string {
  if (valor === null || valor === undefined) return "";
  if (valor instanceof Date && Number.isNaN(valor.getTime())) return "";
  if (typeof valor === "string" && valor.trim() === "") return "";
  const zona = zonaEfectiva(opts.zona);
  const resultado = partesDeValor(valor, zona);
  if (!resultado) return "";
  const { partes } = resultado;
  const hoy = partesDeHoy(opts.hoy, zona);
  if (opts.relativa) {
    if (mismoDia(partes, hoy)) return "Hoy";
    if (opts.relativa === "hoy-ayer" && mismoDia(partes, fechaDesplazada(hoy, -1))) return "Ayer";
    if (opts.relativa === "hoy-manana" && mismoDia(partes, fechaDesplazada(hoy, 1))) return "Mañana";
  }
  return formatearPartes(partes, hoy.anio);
}

/** Formatea el día de una fecha civil o de un instante sin relativos. */
export function formatearDia(valor: string | Date | null | undefined, opts: Omit<OpcionesFecha, "relativa"> = {}): string {
  return formatearFecha(valor, { ...opts, relativa: false });
}

/** Hora `HH:mm` (24 h) de un instante en la zona del negocio. */
export function formatearHora(valor: string | Date | null | undefined, opts: { zona?: string } = {}): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "string" && (valor.trim() === "" || FORMA_CIVIL.test(valor))) return "";
  if (valor instanceof Date && Number.isNaN(valor.getTime())) return "";
  const p = partesEnZona(valor, opts.zona);
  if (!p) return "";
  return `${String(p.hora).padStart(2, "0")}:${String(p.minuto).padStart(2, "0")}`;
}

/** Fecha y hora con el separador único « · »: «22 dic, 2027 · 23:54». */
export function formatearFechaYHora(
  valor: string | Date | null | undefined,
  opts: OpcionesFecha = {}
): string {
  const fecha = formatearFecha(valor, opts);
  if (!fecha) return "";
  if (typeof valor === "string" && FORMA_CIVIL.test(valor)) return fecha;
  const hora = formatearHora(valor, { zona: opts.zona });
  return hora ? `${fecha} · ${hora}` : fecha;
}

/** Solo la hora de un instante, con el mismo formato que las tablas. */
export function formatearHoraDe(valor: string | Date | null | undefined, zona?: string): string {
  return formatearHora(valor, { zona });
}
