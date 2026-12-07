/**
 * Filtros del panel de Inventario (Disponibilidad, Estado, IVA, Precio y
 * Actualizado) más la búsqueda de texto.
 *
 * Puro y sin React. Reutiliza `estadoDeStock` (lo que es «bajo» o «agotado»),
 * `filtrarListado` (la búsqueda sin acentos) y el filtro de fecha de los
 * listados. Los conteos del panel salen de los artículos ya cargados: el
 * conteo de una faceta ignora su propio filtro pero respeta los demás, así
 * cada casilla dice cuántos resultados habría al marcarla.
 */

import { estadoDeStock, ETIQUETA_ESTADO_DE_STOCK, type EstadoDeStock } from "@/lib/inventario";
import { FILTRO_TODOS, filtrarListado } from "@/lib/listado";
import {
  FILTRO_FECHA_TODAS,
  OPCIONES_FILTRO_FECHA,
  dentroDeRango,
  rangoDeFiltro,
  resumenFiltroFecha,
  type FiltroFecha,
} from "@/lib/filtro-fechas";
import { parseMoneyToCents } from "@/lib/money";

export type EstadoActivo = "activos" | "inactivos" | "todos";
export type FiltroIva = "con" | "sin";
export type Faceta = "disponibilidad" | "estado" | "iva" | "precio" | "fecha";

export type ArticuloFiltrable = {
  name: string;
  sku: string;
  stock: number;
  minimumStock: number;
  active: boolean;
  priceMinor: number;
  taxRateBps: number | null;
  updatedAt: string;
};

export type FiltrosInventario = {
  texto: string;
  /** Vacío = cualquier disponibilidad. */
  disponibilidad: readonly EstadoDeStock[];
  estado: EstadoActivo;
  /** Vacío = con o sin IVA. */
  iva: readonly FiltroIva[];
  /** Centavos; `null` = sin tope. */
  precioMinMinor: number | null;
  precioMaxMinor: number | null;
  fecha: FiltroFecha;
};

/**
 * Hoy la pantalla muestra todo el catálogo (activos e inactivos): el estado
 * inicial «Todos» conserva ese comportamiento.
 */
export const FILTROS_INICIALES: FiltrosInventario = {
  texto: "",
  disponibilidad: [],
  estado: "todos",
  iva: [],
  precioMinMinor: null,
  precioMaxMinor: null,
  fecha: FILTRO_FECHA_TODAS,
};

export const ETIQUETA_DISPONIBILIDAD: Record<EstadoDeStock, string> = {
  normal: "Disponible",
  bajo: ETIQUETA_ESTADO_DE_STOCK.bajo ?? "Stock bajo",
  agotado: ETIQUETA_ESTADO_DE_STOCK.agotado ?? "Agotado",
};

export const ETIQUETA_ESTADO_ACTIVO: Record<EstadoActivo, string> = {
  activos: "Activos",
  inactivos: "Inactivos",
  todos: "Todos",
};

export const ETIQUETA_IVA: Record<FiltroIva, string> = { con: "Con IVA", sin: "Sin IVA" };

const ORDEN_DISPONIBILIDAD: readonly EstadoDeStock[] = ["normal", "bajo", "agotado"];

/** Con IVA = tasa mayor que cero; «0 %» y sin tasa cuentan como sin IVA. */
export function tieneIva(item: Pick<ArticuloFiltrable, "taxRateBps">): boolean {
  return item.taxRateBps !== null && item.taxRateBps > 0;
}

type Opciones = { ahora: Date; omitir?: Faceta };

function pasaFaceta(item: ArticuloFiltrable, f: FiltrosInventario, ahora: Date, faceta: Faceta): boolean {
  switch (faceta) {
    case "disponibilidad":
      return f.disponibilidad.length === 0 || f.disponibilidad.includes(estadoDeStock(item));
    case "estado":
      return f.estado === "todos" || (f.estado === "activos" ? item.active : !item.active);
    case "iva":
      return f.iva.length === 0 || f.iva.includes(tieneIva(item) ? "con" : "sin");
    case "precio":
      return (
        (f.precioMinMinor === null || item.priceMinor >= f.precioMinMinor) &&
        (f.precioMaxMinor === null || item.priceMinor <= f.precioMaxMinor)
      );
    case "fecha": {
      const rango = rangoDeFiltro(f.fecha.tipo, { ahora, desde: f.fecha.desde, hasta: f.fecha.hasta });
      return rango ? dentroDeRango(item.updatedAt, rango) : true;
    }
  }
}

const FACETAS: readonly Faceta[] = ["disponibilidad", "estado", "iva", "precio", "fecha"];

/** El texto siempre aplica; `omitir` deja fuera una faceta (para sus conteos). */
export function aplicarFiltros<T extends ArticuloFiltrable>(
  items: readonly T[],
  f: FiltrosInventario,
  { ahora, omitir }: Opciones
): T[] {
  const porTexto = filtrarListado(items, {
    texto: f.texto,
    filtro: FILTRO_TODOS,
    textosDe: (i) => [i.sku, i.name],
    filtroDe: () => FILTRO_TODOS,
  });
  const activas = FACETAS.filter((faceta) => faceta !== omitir);
  return porTexto.filter((i) => activas.every((faceta) => pasaFaceta(i, f, ahora, faceta)));
}

export type ConteosInventario = {
  disponibilidad: Record<EstadoDeStock, number>;
  estado: Record<EstadoActivo, number>;
  iva: Record<FiltroIva, number>;
};

export function contarFacetas(
  items: readonly ArticuloFiltrable[],
  f: FiltrosInventario,
  ahora: Date
): ConteosInventario {
  const disponibilidad: Record<EstadoDeStock, number> = { normal: 0, bajo: 0, agotado: 0 };
  for (const i of aplicarFiltros(items, f, { ahora, omitir: "disponibilidad" })) {
    disponibilidad[estadoDeStock(i)] += 1;
  }
  const estado: Record<EstadoActivo, number> = { activos: 0, inactivos: 0, todos: 0 };
  for (const i of aplicarFiltros(items, f, { ahora, omitir: "estado" })) {
    estado[i.active ? "activos" : "inactivos"] += 1;
    estado.todos += 1;
  }
  const iva: Record<FiltroIva, number> = { con: 0, sin: 0 };
  for (const i of aplicarFiltros(items, f, { ahora, omitir: "iva" })) {
    iva[tieneIva(i) ? "con" : "sin"] += 1;
  }
  return { disponibilidad, estado, iva };
}

// ── Chips de filtros activos ────────────────────────────────────────────────

export type ChipFiltro = { id: string; etiqueta: string };

function etiquetaDeFecha(fecha: FiltroFecha): string {
  const base = OPCIONES_FILTRO_FECHA.find((o) => o.valor === fecha.tipo)?.etiqueta ?? "Fecha";
  const resumen = fecha.tipo === "personalizado" ? resumenFiltroFecha(fecha) : null;
  return `Actualizado: ${resumen ?? base}`;
}

/** Un chip por cada filtro que se aparta del estado inicial (el texto no lleva chip: tiene su propia ✕). */
export function chipsActivos(f: FiltrosInventario, formatearPrecio: (centavos: number) => string): ChipFiltro[] {
  const chips: ChipFiltro[] = [];
  for (const d of ORDEN_DISPONIBILIDAD) {
    if (f.disponibilidad.includes(d)) chips.push({ id: `disp:${d}`, etiqueta: ETIQUETA_DISPONIBILIDAD[d] });
  }
  if (f.estado !== FILTROS_INICIALES.estado) {
    chips.push({ id: "estado", etiqueta: `Estado: ${ETIQUETA_ESTADO_ACTIVO[f.estado]}` });
  }
  for (const v of ["con", "sin"] as const) {
    if (f.iva.includes(v)) chips.push({ id: `iva:${v}`, etiqueta: ETIQUETA_IVA[v] });
  }
  const { precioMinMinor: min, precioMaxMinor: max } = f;
  if (min !== null || max !== null) {
    const etiqueta =
      min !== null && max !== null
        ? `Precio: ${formatearPrecio(min)} – ${formatearPrecio(max)}`
        : min !== null
          ? `Precio: desde ${formatearPrecio(min)}`
          : `Precio: hasta ${formatearPrecio(max as number)}`;
    chips.push({ id: "precio", etiqueta });
  }
  if (f.fecha.tipo !== "todas") chips.push({ id: "fecha", etiqueta: etiquetaDeFecha(f.fecha) });
  return chips;
}

/** El mismo filtro sin lo que representaba el chip. Un id desconocido no cambia nada. */
export function quitarChip(f: FiltrosInventario, id: string): FiltrosInventario {
  if (id.startsWith("disp:")) {
    return { ...f, disponibilidad: f.disponibilidad.filter((d) => d !== id.slice(5)) };
  }
  if (id.startsWith("iva:")) {
    return { ...f, iva: f.iva.filter((v) => v !== id.slice(4)) };
  }
  switch (id) {
    case "estado":
      return { ...f, estado: FILTROS_INICIALES.estado };
    case "precio":
      return { ...f, precioMinMinor: null, precioMaxMinor: null };
    case "fecha":
      return { ...f, fecha: FILTRO_FECHA_TODAS };
    default:
      return f;
  }
}

/** Quita todos los filtros del panel y la búsqueda. */
export function limpiarTodo(): FiltrosInventario {
  return { ...FILTROS_INICIALES };
}

/** Cuántos filtros del panel hay activos (para «Filtros · N»; la búsqueda no cuenta). */
export function cantidadFiltrosActivos(f: FiltrosInventario): number {
  return chipsActivos(f, String).length;
}

/** ¿Hay algo que «Limpiar todo» deba limpiar? */
export function hayFiltros(f: FiltrosInventario): boolean {
  return cantidadFiltrosActivos(f) > 0 || f.texto.trim() !== "";
}

// ── Precio ──────────────────────────────────────────────────────────────────

export type PrecioValidado = {
  minMinor: number | null;
  maxMinor: number | null;
  errorMin: string | null;
  errorMax: string | null;
  errorRango: string | null;
};

const MONTO_VALIDO = /^[^\d\s-]{0,3}\s*\d[\d.,\s']*$/;

function leerMonto(texto: string): { centavos: number | null; error: string | null } {
  const limpio = texto.trim();
  if (limpio === "") return { centavos: null, error: null };
  if (/^-/.test(limpio)) return { centavos: null, error: "No puede ser negativo." };
  if (!MONTO_VALIDO.test(limpio)) return { centavos: null, error: "Escribe un monto válido." };
  const centavos = parseMoneyToCents(limpio);
  if (centavos === null) return { centavos: null, error: "Escribe un monto válido." };
  return { centavos, error: null };
}

/** Vacío = sin tope. Un monto ilegible o negativo, o un mínimo mayor que el máximo, dan error. */
export function validarPrecio(minTexto: string, maxTexto: string): PrecioValidado {
  const min = leerMonto(minTexto);
  const max = leerMonto(maxTexto);
  const errorRango =
    min.centavos !== null && max.centavos !== null && min.centavos > max.centavos
      ? "El mínimo no puede ser mayor que el máximo."
      : null;
  return {
    minMinor: min.centavos,
    maxMinor: max.centavos,
    errorMin: min.error,
    errorMax: max.error,
    errorRango,
  };
}

/** ¿El borrador del precio se puede aplicar tal cual? */
export function precioAplicable(p: PrecioValidado): boolean {
  return !p.errorMin && !p.errorMax && !p.errorRango;
}

// ── Preferencia del panel (visible u oculto) ────────────────────────────────

export const CLAVE_PANEL_FILTROS = "ferrychat.inventario.filtros-panel";

type Almacen = Pick<Storage, "getItem" | "setItem">;

/** Pura (almacén inyectado). Visible salvo que se haya ocultado a propósito; nunca lanza. */
export function leerPanelVisibleEn(almacen: Almacen): boolean {
  try {
    return almacen.getItem(CLAVE_PANEL_FILTROS) !== "oculto";
  } catch {
    return true;
  }
}

export function guardarPanelVisibleEn(almacen: Almacen, visible: boolean): void {
  try {
    almacen.setItem(CLAVE_PANEL_FILTROS, visible ? "visible" : "oculto");
  } catch {
    // Sin almacenamiento: la preferencia vive solo en esta pestaña.
  }
}

function almacen(): Almacen | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function leerPanelVisible(): boolean {
  const a = almacen();
  return a ? leerPanelVisibleEn(a) : true;
}

export function guardarPanelVisible(visible: boolean): void {
  const a = almacen();
  if (a) guardarPanelVisibleEn(a, visible);
}
