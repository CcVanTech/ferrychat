import {
  BYTES_OBJETIVO,
  ESCALONES_CALIDAD,
  LADO_OBJETIVO,
  MAX_BYTES_IMAGEN,
  MAX_BYTES_ORIGEN,
  dimensionObjetivo,
  siguienteCalidad,
} from "@/lib/inventario-imagen";

/**
 * 081 — Reducción de la foto en el NAVEGADOR (solo cliente). Decodifica respetando
 * la orientación EXIF, escala el lado largo a 640 px sin ampliar y recodifica a
 * WebP (JPEG si el navegador no codifica WebP). Recodificar elimina el EXIF; el
 * servidor además limpia metadatos por si un cliente de API sube otra cosa.
 */

export class ErrorDeImagen extends Error {}

/** Mensaje claro para el usuario si el archivo no sirve, o `null` si se puede intentar. */
export function motivoDeRechazoDeOrigen(archivo: { type: string; size: number }): string | null {
  if (!archivo.type.startsWith("image/")) return "El archivo no es una imagen.";
  if (archivo.size > MAX_BYTES_ORIGEN) return "La imagen pesa más de 12 MB. Elige una más ligera.";
  return null;
}

function aBlob(lienzo: HTMLCanvasElement | OffscreenCanvas, tipo: string, calidad: number): Promise<Blob | null> {
  if ("convertToBlob" in lienzo) return lienzo.convertToBlob({ type: tipo, quality: calidad }).catch(() => null);
  return new Promise((resolve) => lienzo.toBlob(resolve, tipo, calidad));
}

/** Devuelve la foto reducida lista para subir (≤ 150 KB si es posible). */
export async function reducirImagen(archivo: File): Promise<Blob> {
  const rechazo = motivoDeRechazoDeOrigen(archivo);
  if (rechazo) throw new ErrorDeImagen(rechazo);

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  } catch {
    throw new ErrorDeImagen("No se pudo leer la imagen. Prueba con una foto JPEG, PNG o WebP.");
  }

  try {
    const { ancho, alto } = dimensionObjetivo(bitmap.width, bitmap.height, LADO_OBJETIVO);
    const lienzo: HTMLCanvasElement | OffscreenCanvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(ancho, alto)
        : Object.assign(document.createElement("canvas"), { width: ancho, height: alto });
    const ctx = lienzo.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new ErrorDeImagen("Tu navegador no puede preparar la imagen.");
    // Sin relleno: WebP conserva la transparencia y así el fondo elegido para el artículo se ve
    // a través de ella. Solo si hay que caer a JPEG (que no tiene alfa) se pone blanco detrás.
    ctx.drawImage(bitmap, 0, 0, ancho, alto);

    let tipo = "image/webp";
    let calidad: number | null = ESCALONES_CALIDAD[0];
    let mejor: Blob | null = null;
    while (calidad !== null) {
      let blob = await aBlob(lienzo, tipo, calidad);
      // Un navegador sin codificador WebP devuelve PNG: se pasa a JPEG.
      if (blob && tipo === "image/webp" && blob.type !== "image/webp") {
        tipo = "image/jpeg";
        // JPEG no tiene transparencia: se pondría negra. Se pinta blanco DETRÁS de lo ya dibujado.
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, ancho, alto);
        ctx.globalCompositeOperation = "source-over";
        blob = await aBlob(lienzo, tipo, calidad);
      }
      if (!blob) throw new ErrorDeImagen("No se pudo preparar la imagen.");
      mejor = blob;
      if (blob.size <= BYTES_OBJETIVO) break;
      calidad = siguienteCalidad(calidad);
    }
    if (!mejor || mejor.size > MAX_BYTES_IMAGEN) throw new ErrorDeImagen("La imagen es demasiado grande.");
    return mejor;
  } finally {
    bitmap.close();
  }
}
