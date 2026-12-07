import { iconoDeCategoria } from "@/lib/inventario-iconos";
import { inicialesDe, type PaletaMonograma } from "@/lib/monograma";
import {
  ajusteSeguro, fondoSeguro, paletaDeFondo, type AjusteImagen, type FondoArticulo,
} from "@/lib/inventario-apariencia";

/**
 * 081 — Qué se pinta en la vista previa de un artículo. Cadena de respaldo:
 * foto → ícono del artículo → ícono de su categoría → monograma. Pura: el
 * componente solo dibuja. Una clave de ícono desconocida (o NULL) salta al
 * siguiente paso; una foto que falla al cargar se resuelve llamando de nuevo
 * sin `imagenUrl`. El ajuste de la foto y el fondo viajan en el resultado
 * (valores desconocidos caen al predeterminado).
 */
export type VistaPrevia =
  | { tipo: "foto"; url: string; ajuste: AjusteImagen; fondo: FondoArticulo }
  | { tipo: "icono"; clave: string; paleta: PaletaMonograma }
  | { tipo: "monograma"; iniciales: string; paleta: PaletaMonograma };

export function vistaPrevia(entrada: {
  imagenUrl?: string | null;
  /** Ícono propio del artículo (gana al de la categoría). */
  iconoArticulo?: string | null;
  /** Ícono de la categoría del artículo. */
  icono?: string | null;
  nombre: string;
  ajuste?: string | null;
  fondo?: string | null;
}): VistaPrevia {
  const url = entrada.imagenUrl?.trim();
  if (url) return { tipo: "foto", url, ajuste: ajusteSeguro(entrada.ajuste), fondo: fondoSeguro(entrada.fondo) };
  const paleta = paletaDeFondo(entrada.fondo, entrada.nombre);
  for (const clave of [entrada.iconoArticulo, entrada.icono]) {
    if (clave && iconoDeCategoria(clave)) return { tipo: "icono", clave, paleta };
  }
  return { tipo: "monograma", iniciales: inicialesDe(entrada.nombre), paleta };
}
