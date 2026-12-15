/**
 * 080 — Fecha y hora del listado de Pedidos.
 *
 * La pantalla agrupa los pedidos por día («Hoy», «Ayer» y la fecha larga del
 * resto) y pinta la hora de cada uno. Eso vive aquí, puro, para probarlo sin
 * navegador ni base de datos.
 *
 * Dos decisiones:
 * 1. `ahora` entra como parámetro: la etiqueta depende del día en que se mira,
 *    y una prueba no puede depender del reloj de quien la corre.
 * 2. La zona es opcional: sin ella se usa la del navegador (lo que espera quien
 *    mira la pantalla); con ella, la prueba fija `UTC` y deja de depender del
 *    entorno. El día se calcula con `formatToParts`, nunca leyendo la hora
 *    local del proceso.
 */

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
  "septiembre", "octubre", "noviembre", "diciembre",
];

const MESES_CORTOS = [
  "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic",
];

export type PedidoConFecha = { createdAt: string };

export type GrupoDePedidos<T extends PedidoConFecha> = {
  /** Día de calendario `AAAA-MM-DD`; vacío si la fecha no se puede leer. */
  clave: string;
  /** «Hoy», «Ayer» o «12 de diciembre de 2026». */
  etiqueta: string;
  pedidos: T[];
};

type Partes = { y: number; m: number; d: number; h: number; min: number };

const FORMATOS = new Map<string, Intl.DateTimeFormat>();

function formatoDe(zona?: string): Intl.DateTimeFormat {
  const llave = zona ?? "";
  let formato = FORMATOS.get(llave);
  if (!formato) {
    formato = new Intl.DateTimeFormat("en-CA", {
      ...(zona ? { timeZone: zona } : {}),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    FORMATOS.set(llave, formato);
  }
  return formato;
}

function partesDe(
  instant: string | Date,
  zona?: string
): Partes | null {
  const fecha = typeof instant === "string" ? new Date(instant) : instant;
  if (Number.isNaN(fecha.getTime())) return null;
  const mapa: Record<string, string> = {};
  for (const parte of formatoDe(zona).formatToParts(fecha)) {
    mapa[parte.type] = parte.value;
  }
  const y = Number(mapa.year);
  const m = Number(mapa.month);
  const d = Number(mapa.day);
  const h = Number(mapa.hour);
  const min = Number(mapa.minute);
  if (![y, m, d, h, min].every(Number.isFinite)) return null;
  if (m < 1 || m > 12) return null;
  return { y, m, d, h: h % 24, min };
}

const dos = (n: number): string => String(n).padStart(2, "0");

function claveDe(p: Partes): string {
  return `${p.y}-${dos(p.m)}-${dos(p.d)}`;
}

/** El día anterior como fecha de calendario, sin zona ni horario de verano. */
function claveAnterior(p: Partes): string {
  const anterior = new Date(Date.UTC(p.y, p.m - 1, p.d - 1));
  return `${anterior.getUTCFullYear()}-${dos(anterior.getUTCMonth() + 1)}-${dos(anterior.getUTCDate())}`;
}

/** "09:40" en la zona pedida (la del navegador si se omite). */
export function horaDePedido(instant: string | Date, zona?: string): string {
  const p = partesDe(instant, zona);
  if (!p) return "";
  return `${dos(p.h)}:${dos(p.min)}`;
}

/** El día de un pedido, con «Hoy»/«Ayer» relativos a `ahora`. */
export function diaDePedido(
  instant: string | Date,
  ahora: Date,
  zona?: string
): { clave: string; etiqueta: string } {
  const p = partesDe(instant, zona);
  if (!p) return { clave: "", etiqueta: "Sin fecha" };
  const clave = claveDe(p);
  const hoy = partesDe(ahora, zona);
  if (hoy) {
    if (clave === claveDe(hoy)) return { clave, etiqueta: "Hoy" };
    if (clave === claveAnterior(hoy)) return { clave, etiqueta: "Ayer" };
  }
  return { clave, etiqueta: `${p.d} de ${MESES[p.m - 1]} de ${p.y}` };
}

/**
 * "6 dic · 18:13": fecha corta en una sola línea para tablas compactas.
 */
export function fechaCortaDePedido(
  instant: string | Date,
  zona?: string
): string {
  const p = partesDe(instant, zona);
  if (!p) return "";
  return `${p.d} ${MESES_CORTOS[p.m - 1]} · ${dos(p.h)}:${dos(p.min)}`;
}

/**
 * "Ayer · 16:20" / "16 nov · 01:45": igual de corta, pero con el día relativo
 * a `ahora` cuando es hoy o ayer. Pensada para filas de una sola línea donde
 * el espacio es escaso (trazabilidad del cajón y tabla de Movimientos).
 */
export function fechaCortaRelativa(
  instant: string | Date,
  ahora: Date,
  zona?: string
): string {
  const p = partesDe(instant, zona);
  if (!p) return "";
  const hoy = partesDe(ahora, zona);
  const hora = `${dos(p.h)}:${dos(p.min)}`;
  if (hoy) {
    if (claveDe(p) === claveDe(hoy)) return `Hoy · ${hora}`;
    if (claveDe(p) === claveAnterior(hoy)) return `Ayer · ${hora}`;
  }
  return `${p.d} ${MESES_CORTOS[p.m - 1]} · ${hora}`;
}

/**
 * 4 dic, 2026: fecha corta con año, para columnas donde la hora va aparte.
 */
export function fechaCortaConAnio(instant: string | Date, zona?: string): string {
  const p = partesDe(instant, zona);
  if (!p) return "";
  return `${p.d} ${MESES_CORTOS[p.m - 1]}, ${p.y}`;
}

/** "Hoy · 09:40" o "12 de diciembre de 2026 · 10:00", para la tabla. */
export function fechaYHoraDePedido(
  instant: string | Date,
  ahora: Date,
  zona?: string
): string {
  const dia = diaDePedido(instant, ahora, zona);
  if (!dia.clave) return dia.etiqueta;
  return `${dia.etiqueta} · ${horaDePedido(instant, zona)}`;
}

const milisegundos = (instant: string): number => {
  const ms = Date.parse(instant);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
};

export type GrupoDeDia<T> = { clave: string; etiqueta: string; items: T[] };

/**
 * Cualquier lista agrupada por día según el instante que diga `instantDe`
 * (Pedidos: creación; Inventario: última actualización). Lo más reciente
 * primero, también dentro de cada grupo; no muta la entrada. Una fecha
 * ilegible cae en «Sin fecha» al final, en vez de desaparecer sin avisar.
 */
export function agruparPorDia<T>(
  items: readonly T[],
  instantDe: (item: T) => string,
  ahora: Date,
  zona?: string
): GrupoDeDia<T>[] {
  const ordenados = [...items].sort((a, b) => {
    const ta = milisegundos(instantDe(a));
    const tb = milisegundos(instantDe(b));
    if (ta === tb) return 0;
    return ta > tb ? -1 : 1;
  });

  const grupos = new Map<string, GrupoDeDia<T>>();
  for (const item of ordenados) {
    const dia = diaDePedido(instantDe(item), ahora, zona);
    const llave = dia.clave || "sin-fecha";
    const grupo = grupos.get(llave);
    if (grupo) grupo.items.push(item);
    else grupos.set(llave, { ...dia, items: [item] });
  }
  return [...grupos.values()];
}

/** Los pedidos agrupados por día (ver `agruparPorDia`). */
export function agruparPedidosPorDia<T extends PedidoConFecha>(
  pedidos: readonly T[],
  ahora: Date,
  zona?: string
): GrupoDePedidos<T>[] {
  return agruparPorDia(pedidos, (p) => p.createdAt, ahora, zona).map(
    ({ clave, etiqueta, items }) => ({ clave, etiqueta, pedidos: items })
  );
}
