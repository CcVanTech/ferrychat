/**
 * Lógica pura del botón «Actualizar inventario»: corre la recarga y garantiza
 * que el botón se libere SIEMPRE (éxito, error, excepción síncrona o promesa
 * que nunca se resuelve), con un tope de espera como red de seguridad.
 */
export type ResultadoRecarga = "ok" | "error";

export const TOPE_RECARGA_INVENTARIO_MS = 15_000;

export async function correrRecarga(
  onRecargar: () => Promise<void>,
  estado: { empezar: () => void; terminar: (resultado: ResultadoRecarga) => void },
  topeMs: number = TOPE_RECARGA_INVENTARIO_MS,
): Promise<ResultadoRecarga> {
  estado.empezar();
  let resultado: ResultadoRecarga = "ok";
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(onRecargar),
      new Promise<never>((_, rechazar) => { reloj = setTimeout(() => rechazar(new Error("tiempo agotado")), topeMs); }),
    ]);
  } catch {
    resultado = "error";
  } finally {
    if (reloj) clearTimeout(reloj);
    estado.terminar(resultado);
  }
  return resultado;
}
