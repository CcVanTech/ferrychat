import {
  ZONA_POR_DEFECTO,
  fechaCivilEnZona,
  formatearFecha,
  formatearFechaYHora,
  formatearHora,
} from "@/lib/fechas";

/**
 * 080 — Fecha y hora del listado de Pedidos.
 *
 * La pantalla agrupa los pedidos por día («Hoy», «Ayer» y la fecha del resto)
 * y pinta la hora de cada uno. El formato de salida vive en `lib/fechas.ts`
 * (097): aquí solo se calcula el día y la hora en la zona del negocio.
 *
 * `ahora` entra como parámetro: la etiqueta depende del día en que se mira y
 * una prueba no puede depender del reloj de quien la corre. La zona es
 * opcional; por omisión, la del negocio.
 */

export type PedidoConFecha = { createdAt: string };

export type GrupoDePedidos<T extends PedidoConFecha> = {
  /** Día de calendario `AAAA-MM-DD`; vacío si la fecha no se puede leer. */
  clave: string;
  /** «Hoy», «Ayer» o «12 dic» / «12 dic, 2026». */
  etiqueta: string;
  pedidos: T[];
};

/** "09:40" en la zona pedida (la del negocio si se omite). */
export function horaDePedido(instant: string | Date, zona?: string): string {
  return formatearHora(instant, { zona: zona ?? ZONA_POR_DEFECTO });
}

/** El día de un pedido, con «Hoy»/«Ayer» relativos a `ahora`. */
export function diaDePedido(
  instant: string | Date,
  ahora: Date,
  zona?: string
): { clave: string; etiqueta: string } {
  const clave = fechaCivilEnZona(instant, zona ?? ZONA_POR_DEFECTO);
  if (!clave) return { clave: "", etiqueta: "Sin fecha" };
  const etiqueta = formatearFecha(instant, {
    zona: zona ?? ZONA_POR_DEFECTO,
    hoy: ahora,
    relativa: "hoy-ayer",
  });
  return { clave, etiqueta: etiqueta || "Sin fecha" };
}

/**
 * "6 dic · 18:13" o "6 dic, 2026 · 18:13": fecha corta en una sola línea para
 * tablas compactas.
 */
export function fechaCortaDePedido(
  instant: string | Date,
  zona?: string,
  hoy?: Date | string
): string {
  return formatearFechaYHora(instant, { zona: zona ?? ZONA_POR_DEFECTO, hoy });
}

/**
 * "Ayer · 16:20" / "16 nov · 01:45" / "16 nov, 2025 · 01:45": igual de corta,
 * pero con el día relativo a `ahora` cuando es hoy o ayer. Pensada para filas
 * de una sola línea donde el espacio es escaso (trazabilidad y Movimientos).
 */
export function fechaCortaRelativa(
  instant: string | Date,
  ahora: Date,
  zona?: string
): string {
  return formatearFechaYHora(instant, {
    zona: zona ?? ZONA_POR_DEFECTO,
    hoy: ahora,
    relativa: "hoy-ayer",
  });
}

/**
 * "4 dic" o "4 dic, 2026": fecha corta para columnas donde la hora va aparte.
 * El nombre histórico se conserva; el año se omite si es el actual.
 */
export function fechaCortaConAnio(
  instant: string | Date,
  zona?: string,
  hoy?: Date | string
): string {
  return formatearFecha(instant, { zona: zona ?? ZONA_POR_DEFECTO, hoy });
}

/** "Hoy · 09:40" o "12 dic, 2026 · 10:00", para la tabla. */
export function fechaYHoraDePedido(
  instant: string | Date,
  ahora: Date,
  zona?: string
): string {
  const salida = formatearFechaYHora(instant, {
    zona: zona ?? ZONA_POR_DEFECTO,
    hoy: ahora,
    relativa: "hoy-ayer",
  });
  return salida || "Sin fecha";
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
