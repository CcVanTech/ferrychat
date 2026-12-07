import { iconoDeCategoria } from "@/lib/inventario-iconos";
import { inicialesDe, paletaDe, type PaletaMonograma } from "@/lib/monograma";

/**
 * 081 — Qué se pinta en la vista previa de un artículo. Cadena de respaldo:
 * foto → ícono de la categoría → monograma. Pura: el componente solo dibuja.
 * Una clave de ícono desconocida (o NULL) cae al monograma; una foto que falla
 * al cargar se resuelve llamando de nuevo sin `imagenUrl`.
 */
export type VistaPrevia =
  | { tipo: "foto"; url: string }
  | { tipo: "icono"; clave: string; paleta: PaletaMonograma }
  | { tipo: "monograma"; iniciales: string; paleta: PaletaMonograma };

export function vistaPrevia(entrada: {
  imagenUrl?: string | null;
  icono?: string | null;
  nombre: string;
}): VistaPrevia {
  const url = entrada.imagenUrl?.trim();
  if (url) return { tipo: "foto", url };
  const paleta = paletaDe(entrada.nombre);
  if (entrada.icono && iconoDeCategoria(entrada.icono)) {
    return { tipo: "icono", clave: entrada.icono, paleta };
  }
  return { tipo: "monograma", iniciales: inicialesDe(entrada.nombre), paleta };
}
