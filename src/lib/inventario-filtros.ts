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
import { esTarifaFija } from "@/lib/inventario-iva";
import { parseMoneyToCents } from "@/lib/money";
import { fechaReposicionCorta } from "@/lib/inventario-reposicion";
import { SIN_FAMILIA } from "@/lib/familias";

export type EstadoActivo = "activos" | "inactivos" | "todos";
/** 128 — una tarifa fija (puntos base), «sin» definir (`null`) u «otro» porcentaje. */
export type FiltroIva = "1500" | "800" | "500" | "0" | "sin" | "otro";
export type Faceta = "disponibilidad" | "estado" | "iva" | "precio" | "fecha" | "categoria" | "reposicion" | "familia" | "perdida";
export const FILTRO_SIN_FAMILIA = "sin";

export type ArticuloFiltrable = {
  name: string;
  sku: string;
  stock: number;
  minimumStock: number;
  active: boolean;
  priceMinor: number;
  taxRateBps: number | null;
  updatedAt: string;
  restockDate?: string | null;
  /** 117 — presente solo con permiso de costos. */
  costMinor?: number | null;
  /** 081 — categoría del artículo; ausente o `null` = sin categoría. */
  categoryId?: string | null;
  familyId?: string | null;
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
  fechaReposicion: string | null;
  /** 081 — ids de categoría marcados. Vacío (y sin `sinCategoria`) = cualquiera. */
  categorias: readonly string[];
  /** 081 — «Sin categoría» marcado. Se combina con `categorias` como «o». */
  sinCategoria: boolean;
  /** ID de la rama, «sin», o vacío para todas. */
  familia: string;
  /** 117 — «Se venden a pérdida»: solo se ofrece y se resuelve con costos en el servidor. */
  perdida: boolean;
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
  fechaReposicion: null,
  categorias: [],
  sinCategoria: false,
  familia: "",
  perdida: false,
};

export const ETIQUETA_SIN_CATEGORIA = "Sin categoría";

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

/** En el orden en que se ofrecen. */
export const FILTROS_IVA: readonly FiltroIva[] = ["1500", "800", "500", "0", "sin", "otro"];

export const ETIQUETA_IVA: Record<FiltroIva, string> = {
  "1500": "IVA 15 %", "800": "IVA 8 %", "500": "IVA 5 %", "0": "IVA 0 % explícito",
  sin: "IVA sin definir", otro: "Otra tarifa",
};

const ORDEN_DISPONIBILIDAD: readonly EstadoDeStock[] = ["normal", "bajo", "agotado"];

/** Sin definir (`null`) y 0 % explícito son cosas distintas. */
export function filtroIvaDe({ taxRateBps }: Pick<ArticuloFiltrable, "taxRateBps">): FiltroIva {
  if (taxRateBps === null) return "sin";
  return esTarifaFija(taxRateBps) ? String(taxRateBps) as FiltroIva : "otro";
}

type Opciones = { ahora: Date; omitir?: Faceta; rama?: ReadonlySet<string> };

function pasaFaceta(item: ArticuloFiltrable, f: FiltrosInventario, ahora: Date, faceta: Faceta, rama?: ReadonlySet<string>): boolean {
  switch (faceta) {
    case "familia":
      if (!f.familia) return true;
      if (f.familia === FILTRO_SIN_FAMILIA) return item.familyId == null;
      return item.familyId != null && (item.familyId === f.familia || Boolean(rama?.has(item.familyId)));
    case "reposicion":
      return f.fechaReposicion === null || item.restockDate === f.fechaReposicion;
    case "perdida":
      return !f.perdida || (item.costMinor != null && item.priceMinor < item.costMinor);
    case "disponibilidad":
      return f.disponibilidad.length === 0 || f.disponibilidad.includes(estadoDeStock(item));
    case "estado":
      return f.estado === "todos" || (f.estado === "activos" ? item.active : !item.active);
    case "iva":
      return f.iva.length === 0 || f.iva.includes(filtroIvaDe(item));
    case "precio":
      return (
        (f.precioMinMinor === null || item.priceMinor >= f.precioMinMinor) &&
        (f.precioMaxMinor === null || item.priceMinor <= f.precioMaxMinor)
      );
    case "fecha": {
      const rango = rangoDeFiltro(f.fecha.tipo, { ahora, desde: f.fecha.desde, hasta: f.fecha.hasta });
      return rango ? dentroDeRango(item.updatedAt, rango) : true;
    }
    case "categoria": {
      if (f.categorias.length === 0 && !f.sinCategoria) return true;
      const id = item.categoryId ?? null;
      return id === null ? f.sinCategoria : f.categorias.includes(id);
    }
  }
}

const FACETAS: readonly Faceta[] = ["disponibilidad", "estado", "iva", "precio", "fecha", "categoria", "reposicion", "familia", "perdida"];

/** El texto siempre aplica; `omitir` deja fuera una faceta (para sus conteos). */
export function aplicarFiltros<T extends ArticuloFiltrable>(
  items: readonly T[],
  f: FiltrosInventario,
  { ahora, omitir, rama }: Opciones
): T[] {
  const porTexto = filtrarListado(items, {
    texto: f.texto,
    filtro: FILTRO_TODOS,
    textosDe: (i) => [i.sku, i.name],
    filtroDe: () => FILTRO_TODOS,
  });
  const activas = FACETAS.filter((faceta) => faceta !== omitir);
  return porTexto.filter((i) => activas.every((faceta) => pasaFaceta(i, f, ahora, faceta, rama)));
}

export type ConteosInventario = {
  disponibilidad: Record<EstadoDeStock, number>;
  estado: Record<EstadoActivo, number>;
  iva: Record<FiltroIva, number>;
  /** 081 — por id de categoría (solo las que tienen artículos en lo filtrado). */
  categoria: Record<string, number>;
  sinCategoria: number;
};

export const conteosDeIvaVacios = (): Record<FiltroIva, number> =>
  ({ "1500": 0, "800": 0, "500": 0, "0": 0, sin: 0, otro: 0 });

export function contarFacetas(
  items: readonly ArticuloFiltrable[],
  f: FiltrosInventario,
  ahora: Date,
  rama?: ReadonlySet<string>,
): ConteosInventario {
  const disponibilidad: Record<EstadoDeStock, number> = { normal: 0, bajo: 0, agotado: 0 };
  for (const i of aplicarFiltros(items, f, { ahora, rama, omitir: "disponibilidad" })) {
    disponibilidad[estadoDeStock(i)] += 1;
  }
  const estado: Record<EstadoActivo, number> = { activos: 0, inactivos: 0, todos: 0 };
  for (const i of aplicarFiltros(items, f, { ahora, rama, omitir: "estado" })) {
    estado[i.active ? "activos" : "inactivos"] += 1;
    estado.todos += 1;
  }
  const iva = conteosDeIvaVacios();
  for (const i of aplicarFiltros(items, f, { ahora, rama, omitir: "iva" })) {
    iva[filtroIvaDe(i)] += 1;
  }
  const categoria: Record<string, number> = {};
  let sinCategoria = 0;
  for (const i of aplicarFiltros(items, f, { ahora, rama, omitir: "categoria" })) {
    if (i.categoryId) categoria[i.categoryId] = (categoria[i.categoryId] ?? 0) + 1;
    else sinCategoria += 1;
  }
  return { disponibilidad, estado, iva, categoria, sinCategoria };
}

// ── Chips de filtros activos ────────────────────────────────────────────────

export type ChipFiltro = { id: string; etiqueta: string };

export type OpcionesChipsFecha = { zona?: string; hoy?: Date | string };

function etiquetaDeFecha(fecha: FiltroFecha, opts: OpcionesChipsFecha): string {
  const base = OPCIONES_FILTRO_FECHA.find((o) => o.valor === fecha.tipo)?.etiqueta ?? "Fecha";
  const resumen = fecha.tipo === "personalizado" ? resumenFiltroFecha(fecha, opts) : null;
  return `Actualizado: ${resumen ?? base}`;
}

/** Un chip por cada filtro que se aparta del estado inicial (el texto no lleva chip: tiene su propia ✕). */
export function chipsActivos(
  f: FiltrosInventario,
  formatearPrecio: (centavos: number) => string,
  /** 081 — nombre de una categoría por id; sin él el chip usa el id. */
  nombreCategoria: (id: string) => string = (id) => id,
  rutaFamilia: (id: string) => string = (id) => id,
  opcionesFecha: OpcionesChipsFecha = {},
): ChipFiltro[] {
  const chips: ChipFiltro[] = [];
  if (f.familia) chips.push({
    id: "familia",
    etiqueta: `Familia: ${f.familia === FILTRO_SIN_FAMILIA ? SIN_FAMILIA : rutaFamilia(f.familia)}`,
  });
  for (const id of f.categorias) chips.push({ id: `cat:${id}`, etiqueta: `Categoría: ${nombreCategoria(id)}` });
  if (f.sinCategoria) chips.push({ id: "cat:sin", etiqueta: `Categoría: ${ETIQUETA_SIN_CATEGORIA}` });
  for (const d of ORDEN_DISPONIBILIDAD) {
    if (f.disponibilidad.includes(d)) chips.push({ id: `disp:${d}`, etiqueta: ETIQUETA_DISPONIBILIDAD[d] });
  }
  if (f.estado !== FILTROS_INICIALES.estado) {
    chips.push({ id: "estado", etiqueta: `Estado: ${ETIQUETA_ESTADO_ACTIVO[f.estado]}` });
  }
  for (const v of FILTROS_IVA) {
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
  if (f.fecha.tipo !== "todas") chips.push({ id: "fecha", etiqueta: etiquetaDeFecha(f.fecha, opcionesFecha) });
  if (f.fechaReposicion) {
    chips.push({ id: "reposicion", etiqueta: `Reposición: ${fechaReposicionCorta(f.fechaReposicion, opcionesFecha)}` });
  }
  if (f.perdida) chips.push({ id: "perdida", etiqueta: "Se venden a pérdida" });
  return chips;
}

/** El mismo filtro sin lo que representaba el chip. Un id desconocido no cambia nada. */
export function quitarChip(f: FiltrosInventario, id: string): FiltrosInventario {
  if (id.startsWith("disp:")) {
    return { ...f, disponibilidad: f.disponibilidad.filter((d) => d !== id.slice(5)) };
  }
  if (id === "cat:sin") return { ...f, sinCategoria: false };
  if (id.startsWith("cat:")) return { ...f, categorias: f.categorias.filter((c) => c !== id.slice(4)) };
  if (id.startsWith("iva:")) {
    return { ...f, iva: f.iva.filter((v) => v !== id.slice(4)) };
  }
  switch (id) {
    case "familia":
      return { ...f, familia: "" };
    case "estado":
      return { ...f, estado: FILTROS_INICIALES.estado };
    case "precio":
      return { ...f, precioMinMinor: null, precioMaxMinor: null };
    case "fecha":
      return { ...f, fecha: FILTRO_FECHA_TODAS };
    case "reposicion":
      return { ...f, fechaReposicion: null };
    case "perdida":
      return { ...f, perdida: false };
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

// ── Categorías en la URL (`?categoria=id,id,sin`) ───────────────────────────

export const PARAMETRO_CATEGORIA = "categoria";
export const VALOR_URL_SIN_CATEGORIA = "sin";
const ID_CATEGORIA_VALIDO = /^[A-Za-z0-9_-]{1,64}$/;

/** Lectura segura: ignora vacíos, repetidos y lo que no parece un id. Nunca lanza. */
export function leerCategoriasDeUrl(valor: string | null | undefined): Pick<FiltrosInventario, "categorias" | "sinCategoria"> {
  const ids: string[] = [];
  let sinCategoria = false;
  for (const parte of (valor ?? "").split(",")) {
    const v = parte.trim();
    if (v === VALOR_URL_SIN_CATEGORIA) sinCategoria = true;
    else if (ID_CATEGORIA_VALIDO.test(v) && !ids.includes(v)) ids.push(v);
  }
  return { categorias: ids.slice(0, 50), sinCategoria };
}

/** El valor del parámetro, o `null` si no hay filtro de categoría (se quita de la URL). */
export function valorUrlDeCategorias(f: Pick<FiltrosInventario, "categorias" | "sinCategoria">): string | null {
  const partes = [...f.categorias, ...(f.sinCategoria ? [VALOR_URL_SIN_CATEGORIA] : [])];
  return partes.length > 0 ? partes.join(",") : null;
}

/** Quita los ids que ya no existen. Devuelve el MISMO objeto si no cambia nada. */
export function depurarCategorias(f: FiltrosInventario, idsConocidos: ReadonlySet<string>): FiltrosInventario {
  const vigentes = f.categorias.filter((id) => idsConocidos.has(id));
  return vigentes.length === f.categorias.length ? f : { ...f, categorias: vigentes };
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
