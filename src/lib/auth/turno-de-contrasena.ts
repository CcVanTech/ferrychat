/**
 * 129 — Una escritura de contraseña a la vez. Better Auth verifica la actual y
 * después escribe sin condición: un restablecimiento que caiga en medio se
 * perdería. La app es un solo proceso, así que basta una fila en memoria (en
 * `globalThis`: `next dev` evalúa el módulo una vez por ruta).
 *
 * Quien espera demasiado se va con `TurnoOcupado` sin haber corrido; el turno
 * sigue siendo de quien lo tiene, así que nunca hay dos a la vez.
 */
const global_ = globalThis as unknown as { __ferrychatTurnoDeContrasena?: Promise<unknown> };

/** `esperaMs`: tope en la fila. `candadoMs`: tope de `lock_timeout` al restablecer. */
export const LIMITES_DE_TURNO = { esperaMs: 10_000, candadoMs: 5_000 };

export const TURNO_OCUPADO = "Hay otro cambio de contraseña en curso. Inténtalo de nuevo en unos segundos";

export class TurnoOcupado extends Error {
  constructor() {
    super(TURNO_OCUPADO);
    this.name = "TurnoOcupado";
  }
}

export async function conTurnoDeContrasena<T>(
  tarea: () => Promise<T>,
  esperaMs = LIMITES_DE_TURNO.esperaMs
): Promise<T> {
  const anterior = global_.__ferrychatTurnoDeContrasena ?? Promise.resolve();
  let soltar!: () => void;
  const propio = new Promise<void>((r) => (soltar = r));
  // Aunque esta petición se vaya, la siguiente sigue esperando a la anterior.
  global_.__ferrychatTurnoDeContrasena = anterior.then(() => propio);
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const llego = await Promise.race([
    anterior.then(() => true),
    new Promise<false>((r) => (reloj = setTimeout(() => r(false), esperaMs))),
  ]);
  clearTimeout(reloj);
  try {
    if (!llego) throw new TurnoOcupado();
    return await tarea();
  } finally {
    soltar();
  }
}
