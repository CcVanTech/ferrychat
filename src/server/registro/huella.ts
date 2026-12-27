import { createHash } from "node:crypto";

/**
 * Referencia corta de un identificador externo, solo en servidor. El
 * `wa_message_id` es base64 y lleva dentro el teléfono del cliente: se registra
 * esta huella (`mensajeExterno`). Para hallar la fila:
 * `left(encode(sha256(convert_to(wa_message_id, 'UTF8')), 'hex'), 12)`.
 */
export function huella(valor: string | null | undefined): string | undefined {
  if (!valor) return undefined;
  const corta = createHash("sha256").update(valor).digest("hex").slice(0, 12);
  // Doce cifras pueden confundirse con un teléfono: se marcan para distinguirlas.
  return /^\d+$/.test(corta) ? `h:${corta}` : corta;
}
