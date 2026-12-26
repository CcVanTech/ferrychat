/**
 * Retiro de `{{segmento}}` (spec 100, C18): mostraba al cliente el nombre
 * interno de la audiencia. Se limpia en los mensajes guardados al abrir; las
 * simulaciones del historial NO se tocan. Puro e idempotente.
 */

/** La marca, con la preposición «para», «a» o «de» que la precede, si la hay. */
const MARCA = /(?:(?<![\p{L}\p{N}])(?:[Pp]ara|[Aa]|[Dd]e)\s+)?\{\{\s*segmento\s*\}\}/gu;
const HAY_MARCA = /\{\{\s*segmento\s*\}\}/;

export function quitarSegmento(texto: string): string {
  if (!HAY_MARCA.test(texto)) return texto;
  return texto
    .replace(MARCA, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+(?=[.,;:!?)])/g, "")
    .replace(/^[ \t]+|[ \t]+$/gm, "");
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Sobre lo leído sin validar: lo que no tenga la forma esperada pasa intacto para que Zod decida. */
export function migrarMensajes(datos: unknown): { datos: unknown; migrado: boolean } {
  if (!esObjeto(datos) || !Array.isArray(datos.campanas)) return { datos, migrado: false };
  let migrado = false;
  const campanas = datos.campanas.map((c: unknown) => {
    if (!esObjeto(c) || typeof c.mensaje !== "string") return c;
    const mensaje = quitarSegmento(c.mensaje);
    if (mensaje === c.mensaje) return c;
    migrado = true;
    return { ...c, mensaje };
  });
  return { datos: { ...datos, campanas }, migrado };
}
