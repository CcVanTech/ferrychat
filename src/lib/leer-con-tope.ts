/**
 * Lee el cuerpo de una petición o respuesta cortando en cuanto pasa del tope,
 * en vez de cargarlo entero y medirlo después. `null` = excede.
 */
export async function leerConTope(origen: Request | Response, maxBytes: number): Promise<Buffer | null> {
  const declarado = Number(origen.headers.get("content-length") ?? 0);
  if (declarado > maxBytes) {
    await origen.body?.cancel().catch(() => {});
    return null;
  }
  if (!origen.body) return Buffer.alloc(0);
  const lector = origen.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) return Buffer.concat(trozos);
    total += value.byteLength;
    if (total > maxBytes) {
      await lector.cancel().catch(() => {});
      return null;
    }
    trozos.push(value);
  }
}
