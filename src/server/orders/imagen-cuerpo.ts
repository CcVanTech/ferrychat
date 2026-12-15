/**
 * 081 — Lee el cuerpo de una petición con un TOPE, sin bufferizar de más: se
 * rechaza por `Content-Length` antes de leer nada y, como esa cabecera puede
 * faltar o mentir, también al pasar del tope mientras se lee el flujo (en ese
 * caso se cancela la lectura y no se sigue acumulando).
 */
export type CuerpoAcotado = { ok: true; bytes: Uint8Array } | { ok: false; motivo: "demasiado_grande" };

export async function leerCuerpoAcotado(request: Request, maxBytes: number): Promise<CuerpoAcotado> {
  const declarado = Number(request.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > maxBytes) return { ok: false, motivo: "demasiado_grande" };
  if (!request.body) return { ok: true, bytes: new Uint8Array(0) };

  const lector = request.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await lector.cancel().catch(() => {});
      return { ok: false, motivo: "demasiado_grande" };
    }
    trozos.push(value);
  }
  const bytes = new Uint8Array(total);
  let o = 0;
  for (const t of trozos) {
    bytes.set(t, o);
    o += t.byteLength;
  }
  return { ok: true, bytes };
}
