/**
 * 080 — Filtro por fecha de los listados (Pedidos, Inventario y, más adelante,
 * Movimientos).
 *
 * Puro y sin React: la pantalla elige una opción, aquí se traduce a un rango de
 * instantes y se decide si una fila cae dentro. Los límites son de DÍA LOCAL:
 * el rango empieza a las 00:00 y termina en la 00:00 del día siguiente
 * (extremo exclusivo), que es lo que espera quien mira «Hoy» en su calendario.
 * `ahora` entra como parámetro para que una prueba no dependa del reloj.
 */

export const OPCIONES_FILTRO_FECHA = [
  { valor: "todas", etiqueta: "Todas las fechas" },
  { valor: "hoy", etiqueta: "Hoy" },
  { valor: "ayer", etiqueta: "Ayer" },
  { valor: "7d", etiqueta: "Últimos 7 días" },
  { valor: "mes", etiqueta: "Este mes" },
  { valor: "mes-pasado", etiqueta: "Mes pasado" },
  { valor: "año", etiqueta: "Este año" },
  { valor: "personalizado", etiqueta: "Personalizado" },
] as const;

export type TipoFiltroFecha = (typeof OPCIONES_FILTRO_FECHA)[number]["valor"];

export type FiltroFecha = {
  tipo: TipoFiltroFecha;
  /** Solo con «personalizado»: `AAAA-MM-DD` (día local). */
  desde?: string;
  hasta?: string;
};

export const FILTRO_FECHA_TODAS: FiltroFecha = { tipo: "todas" };

/** Rango de instantes `[desde, hasta)` en milisegundos. */
export type RangoDeFechas = { desde: number; hasta: number };

const TIPOS = new Set<string>(OPCIONES_FILTRO_FECHA.map((o) => o.valor));
const FECHA_TEXTO = /^\d{4}-\d{2}-\d{2}$/;

const dos = (n: number): string => String(n).padStart(2, "0");

/** El día de HOY como `AAAA-MM-DD` en hora local (nunca en UTC). */
export function fechaISOHoy(ahora: Date): string {
  return `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
}

/** ¿Es una de las opciones que ofrece el selector? */
export function esTipoFiltroFecha(valor: unknown): valor is TipoFiltroFecha {
  return typeof valor === "string" && TIPOS.has(valor);
}

/**
 * Deja cualquier valor leído (p. ej. de localStorage) en un filtro válido. Un
 * tipo desconocido cae a «todas»; las fechas solo sobreviven con «personalizado».
 */
export function normalizarFiltroFecha(valor: unknown): FiltroFecha {
  if (typeof valor !== "object" || valor === null) return FILTRO_FECHA_TODAS;
  const { tipo, desde, hasta } = valor as Record<string, unknown>;
  if (!esTipoFiltroFecha(tipo)) return FILTRO_FECHA_TODAS;
  if (tipo !== "personalizado") return { tipo };
  const limpio: FiltroFecha = { tipo };
  if (typeof desde === "string" && FECHA_TEXTO.test(desde)) limpio.desde = desde;
  if (typeof hasta === "string" && FECHA_TEXTO.test(hasta)) limpio.hasta = hasta;
  return limpio;
}

function inicioDelDia(fecha: Date): number {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()).getTime();
}

function inicioDelDiaSiguiente(fecha: Date): number {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + 1).getTime();
}

function sumarDias(fecha: Date, dias: number): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias);
}

/** `AAAA-MM-DD` como fecha local a medianoche; `null` si no es una fecha real. */
export function fechaDeTexto(texto?: string): Date | null {
  if (!texto || !FECHA_TEXTO.test(texto)) return null;
  const [anio, mes, dia] = texto.split("-").map(Number) as [number, number, number];
  const fecha = new Date(anio, mes - 1, dia);
  // `Date` normaliza 2026-02-31 a marzo: se descarta en vez de aceptarlo.
  if (
    fecha.getFullYear() !== anio ||
    fecha.getMonth() !== mes - 1 ||
    fecha.getDate() !== dia
  ) {
    return null;
  }
  return fecha;
}

const DIA_CORTO = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });

/**
 * Texto corto del rango aplicado, para que el `select` enseñe la selección:
 * «4 dic», «4 dic – 6 dic», «Desde 4 dic» o «Hasta 4 dic». Solo existe para
 * «personalizado» y con al menos una fecha válida. Un rango invertido se
 * muestra en el mismo orden en que lo aplica `rangoDeFiltro`.
 */
export function resumenFiltroFecha(filtro: FiltroFecha): string | null {
  if (filtro.tipo !== "personalizado") return null;
  let desde = fechaDeTexto(filtro.desde);
  let hasta = fechaDeTexto(filtro.hasta);
  if (!desde && !hasta) return null;
  if (desde && hasta && desde.getTime() > hasta.getTime()) {
    [desde, hasta] = [hasta, desde];
  }
  const fmt = (fecha: Date) => DIA_CORTO.format(fecha);
  if (desde && hasta) {
    return desde.getTime() === hasta.getTime()
      ? fmt(desde)
      : `${fmt(desde)} – ${fmt(hasta)}`;
  }
  return desde ? `Desde ${fmt(desde)}` : `Hasta ${fmt(hasta!)}`;
}

/**
 * El rango que corresponde a una opción. `null` («todas» o un personalizado sin
 * fechas) significa «sin restricción». Un personalizado invertido se endereza
 * en vez de dejar la lista vacía por un clic de más.
 */
export function rangoDeFiltro(
  opcion: TipoFiltroFecha,
  { ahora, desde, hasta }: { ahora: Date; desde?: string; hasta?: string }
): RangoDeFechas | null {
  switch (opcion) {
    case "hoy":
      return { desde: inicioDelDia(ahora), hasta: inicioDelDiaSiguiente(ahora) };
    case "ayer": {
      const ayer = sumarDias(ahora, -1);
      return { desde: inicioDelDia(ayer), hasta: inicioDelDiaSiguiente(ayer) };
    }
    case "7d": {
      const seisAntes = sumarDias(ahora, -6);
      return { desde: inicioDelDia(seisAntes), hasta: inicioDelDiaSiguiente(ahora) };
    }
    case "mes": {
      const y = ahora.getFullYear();
      const m = ahora.getMonth();
      return { desde: new Date(y, m, 1).getTime(), hasta: new Date(y, m + 1, 1).getTime() };
    }
    case "mes-pasado": {
      const y = ahora.getFullYear();
      const m = ahora.getMonth();
      return { desde: new Date(y, m - 1, 1).getTime(), hasta: new Date(y, m, 1).getTime() };
    }
    case "año": {
      const y = ahora.getFullYear();
      return { desde: new Date(y, 0, 1).getTime(), hasta: new Date(y + 1, 0, 1).getTime() };
    }
    case "personalizado": {
      // Nada del futuro: una fecha posterior a hoy cuenta como hoy. El día
      // sigue completo, y el extremo superior continúa siendo exclusivo del
      // día siguiente.
      const hoy = fechaDeTexto(fechaISOHoy(ahora));
      const recortar = (fecha: Date | null): Date | null => {
        if (!fecha) return null;
        return hoy && fecha.getTime() > hoy.getTime() ? hoy : fecha;
      };
      let inicio = recortar(fechaDeTexto(desde));
      let fin = recortar(fechaDeTexto(hasta));
      if (!inicio && !fin) return null;
      if (inicio && fin && inicio.getTime() > fin.getTime()) {
        [inicio, fin] = [fin, inicio];
      }
      return {
        desde: inicio ? inicio.getTime() : Number.NEGATIVE_INFINITY,
        hasta: fin ? inicioDelDiaSiguiente(fin) : Number.POSITIVE_INFINITY,
      };
    }
    default:
      return null;
  }
}

/** ¿El instante cae dentro del rango? Sin rango, todo entra. Una fecha rota, no. */
export function dentroDeRango(
  instant: string | Date,
  rango: RangoDeFechas | null
): boolean {
  if (!rango) return true;
  const ms = typeof instant === "string" ? Date.parse(instant) : instant.getTime();
  if (Number.isNaN(ms)) return false;
  return ms >= rango.desde && ms < rango.hasta;
}
