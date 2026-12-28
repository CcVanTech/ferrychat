/**
 * 108 — Paginación de Inventario y Movimientos (3.5c/d).
 *
 * Puro y compartido por la pantalla y las pruebas: tamaños de página, órdenes
 * que entiende el servidor y la consulta normalizada que viaja a la API. La
 * consulta ordena sus claves y listas para que la huella de la referencia
 * estable no cambie por el orden en que se marcan las casillas.
 */

import { FILTROS_IVA, type EstadoActivo, type FiltroIva, type FiltrosInventario } from "@/lib/inventario-filtros";
import type { OrdenInventario } from "@/lib/inventario-orden";
import type { Direccion } from "@/lib/orden-listado";
import type { RangoDeFechas } from "@/lib/filtro-fechas";

export const INVENTARIO_TARJETAS_POR_PAGINA = 24;
export const INVENTARIO_TABLA_POR_PAGINA = 25;
export const INVENTARIO_LISTA_POR_PAGINA = 25;
export const INVENTARIO_LIMITE_MAXIMO = 500;

export const ORDENES_DE_INVENTARIO = [
  "nombre", "producto", "sku", "categoria", "promo", "existencia", "minimo",
  "estado", "precio", "precioConIva", "iva", "actualizado",
] as const;
export type OrdenDeInventario = (typeof ORDENES_DE_INVENTARIO)[number];

export function esOrdenDeInventario(valor: unknown): valor is OrdenDeInventario {
  return typeof valor === "string" && (ORDENES_DE_INVENTARIO as readonly string[]).includes(valor);
}

/** El selector de Lista/Tarjetas tiene una dirección fija por concepto. */
export function direccionDeOrdenLista(orden: OrdenInventario): Direccion {
  return orden === "actualizado" ? "desc" : "asc";
}

/** Parámetros de la consulta paginada de Inventario (sin página, limit ni ref). */
export function consultaInventario({
  filtros,
  rangoActualizado,
  orden,
  dir,
}: {
  filtros: FiltrosInventario;
  rangoActualizado: RangoDeFechas | null;
  orden: OrdenDeInventario;
  dir: Direccion;
}): string {
  const p = new URLSearchParams();
  const texto = filtros.texto.trim();
  if (texto) p.set("q", texto);
  if (filtros.disponibilidad.length > 0) {
    p.set("disponibilidad", [...filtros.disponibilidad].sort().join(","));
  }
  if (filtros.estado !== "todos") p.set("estado", filtros.estado);
  if (filtros.iva.length > 0) p.set("iva", [...filtros.iva].sort().join(","));
  if (filtros.precioMinMinor !== null) p.set("precioMin", String(filtros.precioMinMinor));
  if (filtros.precioMaxMinor !== null) p.set("precioMax", String(filtros.precioMaxMinor));
  if (rangoActualizado) {
    if (Number.isFinite(rangoActualizado.desde)) {
      p.set("desde", new Date(rangoActualizado.desde).toISOString());
    }
    if (Number.isFinite(rangoActualizado.hasta)) {
      p.set("hasta", new Date(rangoActualizado.hasta).toISOString());
    }
  }
  if (filtros.fechaReposicion) p.set("reposicion", filtros.fechaReposicion);
  if (filtros.categorias.length > 0) {
    p.set("categorias", [...filtros.categorias].sort().join(","));
  }
  if (filtros.sinCategoria) p.set("sinCategoria", "true");
  if (filtros.familia) p.set("familia", filtros.familia);
  if (filtros.perdida) p.set("perdida", "true");
  p.set("orden", orden);
  p.set("dir", dir);
  return p.toString();
}

export type FiltrosInventarioServidor = {
  q?: string;
  disponibilidad?: Array<"normal" | "bajo" | "agotado">;
  estado?: EstadoActivo;
  iva?: FiltroIva[];
  precioMin?: number;
  precioMax?: number;
  desde?: Date;
  hasta?: Date;
  reposicion?: string;
  categorias?: string[];
  sinCategoria?: boolean;
  familia?: string;
  perdida?: boolean;
};

export const DISPONIBILIDADES_VALIDAS = ["normal", "bajo", "agotado"] as const;
export const IVAS_VALIDOS = FILTROS_IVA;
export const ESTADOS_VALIDOS = ["activos", "inactivos", "todos"] as const;
