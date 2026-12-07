import { z } from "zod";
import { CLASES_PALETA, PALETAS_MONOGRAMA, paletaDe, type PaletaMonograma } from "@/lib/monograma";
import { CLAVES_ICONO } from "@/lib/inventario-iconos";

/**
 * 081 (F3b) — Apariencia de un artículo: ajuste de la foto y fondo. Listas
 * cerradas y compartidas entre servidor y cliente; la base guarda la clave sin
 * `CHECK` (ampliar la lista no exige migración) y el servicio la valida con zod.
 *
 * El fondo es una paleta de TOKENS del tema (las mismas seis del monograma, con
 * contraste medido en claro y oscuro); nunca un color libre. `auto` conserva el
 * comportamiento anterior: color estable derivado del nombre (ícono y monograma)
 * y neutro tras la foto.
 */

export const AJUSTES_IMAGEN = ["cover", "contain"] as const;
export type AjusteImagen = (typeof AJUSTES_IMAGEN)[number];
export const AJUSTE_IMAGEN_POR_DEFECTO: AjusteImagen = "cover";

export const ETIQUETAS_AJUSTE: Record<AjusteImagen, string> = {
  cover: "Llenar el recuadro",
  contain: "Mostrar completa",
};

export const FONDOS_ARTICULO = ["auto", ...PALETAS_MONOGRAMA] as const;
export type FondoArticulo = (typeof FONDOS_ARTICULO)[number];
export const FONDO_POR_DEFECTO: FondoArticulo = "auto";

export const ETIQUETAS_FONDO: Record<FondoArticulo, string> = {
  auto: "Automático",
  neutral: "Neutro",
  brand: "Primario suave",
  info: "Azul suave",
  success: "Verde suave",
  warning: "Ámbar suave",
  danger: "Rojo suave",
};

export const ajusteImagenSchema = z.enum(AJUSTES_IMAGEN);
export const fondoArticuloSchema = z.enum(FONDOS_ARTICULO);

export function esAjusteImagen(valor: unknown): valor is AjusteImagen {
  return ajusteImagenSchema.safeParse(valor).success;
}

export function esFondoArticulo(valor: unknown): valor is FondoArticulo {
  return fondoArticuloSchema.safeParse(valor).success;
}

/** Un valor desconocido (dato viejo o lista que cambió) cae al predeterminado: nunca rompe el render. */
export function ajusteSeguro(valor: unknown): AjusteImagen {
  return esAjusteImagen(valor) ? valor : AJUSTE_IMAGEN_POR_DEFECTO;
}

export function fondoSeguro(valor: unknown): FondoArticulo {
  return esFondoArticulo(valor) ? valor : FONDO_POR_DEFECTO;
}

/** Paleta del mosaico (ícono o monograma): la elegida o, en `auto`, la estable del nombre. */
export function paletaDeFondo(fondo: unknown, nombre: string): PaletaMonograma {
  const f = fondoSeguro(fondo);
  return f === "auto" ? paletaDe(nombre) : f;
}

/** Clases del fondo detrás de la foto: `auto` es el neutro de siempre. */
export function clasesFondoFoto(fondo: unknown): string {
  const f = fondoSeguro(fondo);
  return f === "auto" ? "border-border bg-secondary" : CLASES_PALETA[f];
}

/** Lo que de la apariencia viaja en el DTO del artículo (todo opcional: datos viejos o selectores). */
export type AparienciaArticulo = {
  icon?: string | null;
  imageFit?: string | null;
  imageBg?: string | null;
};

export type CodigoAparienciaInvalida = "icono_invalido" | "ajuste_invalido" | "fondo_invalido";

/**
 * Valida lo que un cuerpo trae de apariencia contra las listas cerradas.
 * `undefined` = no se toca; `icon: null` quita el ícono del artículo.
 * Devuelve el código tipado del primer campo inválido, o `null`.
 */
export function aparienciaInvalida(datos: {
  icon?: string | null;
  imageFit?: string;
  imageBg?: string;
}): CodigoAparienciaInvalida | null {
  if (datos.icon !== undefined && datos.icon !== null && !(CLAVES_ICONO as readonly string[]).includes(datos.icon)) {
    return "icono_invalido";
  }
  if (datos.imageFit !== undefined && !esAjusteImagen(datos.imageFit)) return "ajuste_invalido";
  if (datos.imageBg !== undefined && !esFondoArticulo(datos.imageBg)) return "fondo_invalido";
  return null;
}

export const MENSAJES_APARIENCIA_INVALIDA: Record<CodigoAparienciaInvalida, string> = {
  icono_invalido: "El ícono no está en la lista",
  ajuste_invalido: "El ajuste de la imagen no es válido",
  fondo_invalido: "El fondo no está en la lista",
};
