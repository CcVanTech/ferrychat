/**
 * 080 — Búsqueda y filtro de los listados de Pedidos e Inventario.
 *
 * Puro: el componente decide qué textos y qué estado tiene cada fila; aquí solo
 * se compara. La búsqueda ignora mayúsculas y acentos («maria» encuentra
 * «María») y exige que cada término aparezca en algún texto de la fila.
 */

export const FILTRO_TODOS = "todos";

/**
 * Filtro por tipo de entrega de la lista de Pedidos. Sus valores son los
 * mismos del dominio (`retiro` | `domicilio`); un pedido antiguo sin
 * `deliveryType` se trata como `retiro`, el valor por defecto del esquema.
 */
export type FiltroEntrega = "todos" | "retiro" | "domicilio";

export const FILTRO_ENTREGA_TODOS: FiltroEntrega = "todos";

export const FILTROS_ENTREGA: ReadonlyArray<{ valor: FiltroEntrega; etiqueta: string }> = [
  { valor: FILTRO_ENTREGA_TODOS, etiqueta: "Todas" },
  { valor: "domicilio", etiqueta: "A domicilio" },
  { valor: "retiro", etiqueta: "Retiro" },
];

export function esFiltroEntrega(valor: unknown): valor is FiltroEntrega {
  return valor === "todos" || valor === "retiro" || valor === "domicilio";
}

/** Tipo efectivo de entrega: solo `domicilio` es domicilio; ausente o raro → `retiro`. */
export function tipoEntregaDe(p: { deliveryType?: string | null }): "retiro" | "domicilio" {
  return p.deliveryType === "domicilio" ? "domicilio" : "retiro";
}

/** ¿El pedido pasa el filtro de entrega? «todos» (o vacío) deja pasar todo. */
export function cumpleFiltroEntrega(
  p: { deliveryType?: string | null },
  filtro: string
): boolean {
  return filtro === FILTRO_ENTREGA_TODOS || filtro === "" || tipoEntregaDe(p) === filtro;
}

/** Filtra por tipo de entrega sin mutar; se encadena con `filtrarListado`. */
export function filtrarPorEntrega<T extends { deliveryType?: string | null }>(
  items: readonly T[],
  filtro: string
): T[] {
  return items.filter((item) => cumpleFiltroEntrega(item, filtro));
}

/**
 * Patrón para un `ILIKE '%…%'`: el texto se busca literal. Un `%` o `_` que
 * escriba la persona no se convierte en comodín (el escape por defecto de
 * Postgres es la barra invertida).
 */
export function patronIlike(texto: string): string {
  return `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function filtrarListado<T>(
  items: readonly T[],
  opciones: {
    texto: string;
    filtro: string;
    textosDe: (item: T) => readonly string[];
    filtroDe: (item: T) => string;
  }
): T[] {
  const terminos = normalizarBusqueda(opciones.texto).split(/\s+/).filter(Boolean);
  const conFiltro = opciones.filtro !== FILTRO_TODOS && opciones.filtro !== "";
  return items.filter((item) => {
    if (conFiltro && opciones.filtroDe(item) !== opciones.filtro) return false;
    if (terminos.length === 0) return true;
    const pajar = opciones
      .textosDe(item)
      .map(normalizarBusqueda)
      .join("\n");
    return terminos.every((t) => pajar.includes(t));
  });
}

/** Cuántas filas hay por valor de filtro (para rotular las opciones). */
export function contarPorFiltro<T>(
  items: readonly T[],
  filtroDe: (item: T) => string
): Record<string, number> {
  const cuentas: Record<string, number> = {};
  for (const item of items) {
    const k = filtroDe(item);
    cuentas[k] = (cuentas[k] ?? 0) + 1;
  }
  return cuentas;
}

/** `#pedido=ord_1` → `ord_1`; vacío o de otra clave → `null`. Nunca lanza. */
export function leerParametroHash(hash: string, clave: string): string | null {
  const crudo = hash.startsWith("#") ? hash.slice(1) : hash;
  for (const par of crudo.split("&")) {
    const i = par.indexOf("=");
    if (i < 0 || par.slice(0, i) !== clave) continue;
    try {
      const valor = decodeURIComponent(par.slice(i + 1)).trim();
      return valor === "" ? null : valor;
    } catch {
      return null;
    }
  }
  return null;
}

/** El hash para abrir `id` (o `""` para cerrar y dejar la pantalla limpia). */
export function hashDeDetalle(clave: string, id: string | null): string {
  return id ? `#${clave}=${encodeURIComponent(id)}` : "";
}
